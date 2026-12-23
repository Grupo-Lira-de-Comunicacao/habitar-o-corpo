<?php
/**
 * Plugin Name: Habitar — Conta Única (homologação)
 * Description: Conector OIDC opcional, com vínculo individual a um membro existente. Desativado por padrão.
 * Version: 0.1.0
 * Requires PHP: 8.1
 */
defined('ABSPATH') || exit;

function hbcui_config() {
    if (!defined('HBCUI_ENABLED') || HBCUI_ENABLED !== true || !is_ssl() ||
        !defined('HBCUI_ISSUER') || !defined('HBCUI_CLIENT_ID') || !defined('HBCUI_CLIENT_SECRET') ||
        !is_file(__DIR__.'/vendor/autoload.php')) return null;
    $issuer = HBCUI_ISSUER;
    if (!is_string($issuer) || !preg_match('~^https://[a-z0-9]+\.supabase\.co/auth/v1$~D', $issuer) ||
        !hbcui_uuid(HBCUI_CLIENT_ID) || !is_string(HBCUI_CLIENT_SECRET) || strlen(HBCUI_CLIENT_SECRET)<16) return null;
    return ['issuer'=>$issuer,'id'=>HBCUI_CLIENT_ID,'secret'=>HBCUI_CLIENT_SECRET,
        'callback'=>home_url('/habitar-conta/retorno/','https')];
}
function hbcui_uuid($v) {
    return is_string($v) && preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/D',$v);
}
function hbcui_random() { return bin2hex(random_bytes(32)); }
function hbcui_b64($v) { return rtrim(strtr(base64_encode($v),'+/','-_'),'='); }
function hbcui_table($suffix) { global $wpdb; return $wpdb->prefix.'hbcui_'.$suffix; }
function hbcui_eligible($user) {
    if (!$user instanceof WP_User || !$user->exists() || !function_exists('hbc_is_member') ||
        !defined('HBC_BLOCK') || !hbc_is_member($user) || get_user_meta($user->ID,HBC_BLOCK,true)) return false;
    if (is_multisite() || (array)$user->roles !== ['hbc_member'] || is_super_admin($user->ID)) return false;
    // Fail closed on any additional capability other than the legacy member's read/level_0.
    foreach ((array)$user->allcaps as $cap=>$granted) {
        if ($granted && !in_array($cap,['read','level_0','hbc_member','exist'],true)) return false;
    }
    return true;
}
function hbcui_install() {
    global $wpdb; require_once ABSPATH.'wp-admin/includes/upgrade.php';
    $charset=$wpdb->get_charset_collate(); $links=hbcui_table('links'); $tx=hbcui_table('transactions');
    dbDelta("CREATE TABLE $links (
        wp_user_id bigint(20) unsigned NOT NULL,
        subject char(36) NOT NULL,
        created_at datetime NOT NULL,
        revoked tinyint(1) NOT NULL DEFAULT 0,
        PRIMARY KEY  (wp_user_id),
        UNIQUE KEY subject (subject)
    ) $charset;");
    dbDelta("CREATE TABLE $tx (
        state_hash char(64) NOT NULL,
        cookie_hash char(64) NOT NULL,
        nonce char(64) NOT NULL,
        verifier char(64) NOT NULL,
        mode varchar(8) NOT NULL,
        wp_user_id bigint(20) unsigned NOT NULL,
        session_hash char(64) NOT NULL,
        expires bigint(20) unsigned NOT NULL,
        PRIMARY KEY  (state_hash),
        KEY expires (expires)
    ) $charset;");
}
register_activation_hook(__FILE__,'hbcui_install');

function hbcui_claims_match($claims,$userinfo,$cfg,$nonce,$now) {
    if (!is_object($claims)||!is_object($userinfo)||
        ($claims->iss??null)!==$cfg['issuer'] ||
        !hbcui_uuid($claims->sub??null) || ($userinfo->sub??null)!==$claims->sub ||
        ($claims->nonce??null)!==$nonce || !is_int($claims->exp??null) || $claims->exp<=$now ||
        !is_int($claims->iat??null) || $claims->iat>$now+30 || $claims->iat<$now-600) return false;
    $aud=$claims->aud??null;
    if ($aud!==$cfg['id'] && $aud!==[$cfg['id']]) return false;
    if (isset($claims->azp) && $claims->azp!==$cfg['id']) return false;
    if (($userinfo->email_verified??null)!==true || !is_string($userinfo->email??null) ||
        !is_email($userinfo->email)) return false;
    if (isset($claims->email) && (!is_string($claims->email)||strcasecmp($claims->email,$userinfo->email)!==0)) return false;
    return ['subject'=>$claims->sub,'email'=>strtolower(trim($userinfo->email))];
}
function hbcui_member_matches($user,$email) {
    return hbcui_eligible($user) && is_string($email) && strtolower(trim($user->user_email))===$email;
}
function hbcui_resolve_link($subject,$email) {
    global $wpdb;
    if (!hbcui_uuid($subject)) return 0;
    $row=$wpdb->get_row($wpdb->prepare('SELECT wp_user_id, revoked FROM '.hbcui_table('links').' WHERE subject=%s',$subject));
    if (!$row || (int)$row->revoked!==0) return 0;
    $user=get_userdata((int)$row->wp_user_id);
    return hbcui_member_matches($user,$email) ? (int)$user->ID : 0;
}
function hbcui_record_link($user,$subject,$email) {
    global $wpdb;
    if (!hbcui_uuid($subject)||!hbcui_member_matches($user,$email)) return false;
    // Existing or revoked associations are not overwritten. The database unique constraints
    // prevent parallel requests from binding the same subject or WordPress account twice.
    $existing=$wpdb->get_row($wpdb->prepare('SELECT subject, revoked FROM '.hbcui_table('links').' WHERE wp_user_id=%d',$user->ID));
    if ($existing) return $existing->subject===$subject && (int)$existing->revoked===0;
    $already=$wpdb->get_var($wpdb->prepare('SELECT wp_user_id FROM '.hbcui_table('links').' WHERE subject=%s',$subject));
    if ($already!==null) return false;
    $saved=$wpdb->suppress_errors(true);
    try {
        return $wpdb->insert(hbcui_table('links'),['wp_user_id'=>$user->ID,'subject'=>$subject,'created_at'=>gmdate('Y-m-d H:i:s'),'revoked'=>0],['%d','%s','%s','%d'])===1;
    } finally { $wpdb->suppress_errors($saved); }
}
function hbcui_headers() {
    nocache_headers();
    header('Cache-Control: private, no-store, max-age=0');
    header('Referrer-Policy: no-referrer');
    header('X-Content-Type-Options: nosniff');
    header('X-Robots-Tag: noindex, nofollow');
}
function hbcui_error() {
    hbcui_headers(); wp_die('Não foi possível autorizar a Conta Habitar. Use seu acesso anterior e, se necessário, fale com a administração.', 'Conta Habitar', ['response'=>403]);
}
function hbcui_cookie($value,$expires) {
    setcookie('__Host-hbcui',$value,['expires'=>$expires,'path'=>'/','secure'=>true,'httponly'=>true,'samesite'=>'Lax']);
}
function hbcui_start($cfg) {
    global $wpdb;
    if (($_SERVER['REQUEST_METHOD']??'')!=='POST') hbcui_error();
    $mode=isset($_POST['mode']) && is_string($_POST['mode']) ? wp_unslash($_POST['mode']) : '';
    $nonce=isset($_POST['_wpnonce']) && is_string($_POST['_wpnonce']) ? wp_unslash($_POST['_wpnonce']) : '';
    if (!in_array($mode,['login','link'],true) || !wp_verify_nonce($nonce,'hbcui_'.$mode)) hbcui_error();
    $user=wp_get_current_user();
    if ($mode==='link' && (!is_user_logged_in() || !hbcui_eligible($user) || !wp_get_session_token())) hbcui_error();
    if ($mode==='login' && is_user_logged_in()) hbcui_error();
    $state=hbcui_random();$browser=hbcui_random();$oidc_nonce=hbcui_random();$verifier=hbcui_random();$expires=time()+300;
    $wpdb->query($wpdb->prepare('DELETE FROM '.hbcui_table('transactions').' WHERE expires<%d',time()));
    $ok=$wpdb->insert(hbcui_table('transactions'),[
        'state_hash'=>hash('sha256',$state),'cookie_hash'=>hash('sha256',$browser),'nonce'=>$oidc_nonce,
        'verifier'=>$verifier,'mode'=>$mode,'wp_user_id'=>$mode==='link'?(int)$user->ID:0,
        'session_hash'=>$mode==='link'?hash('sha256',wp_get_session_token()):'', 'expires'=>$expires]);
    if ($ok!==1) hbcui_error();
    hbcui_cookie($browser,$expires);
    $params=['client_id'=>$cfg['id'],'response_type'=>'code','redirect_uri'=>$cfg['callback'],
        'scope'=>'openid email','state'=>$state,'nonce'=>$oidc_nonce,'code_challenge'=>hbcui_b64(hash('sha256',$verifier,true)),
        'code_challenge_method'=>'S256'];
    hbcui_headers();
    // Destination constructed from a pinned, validated HTTPS project issuer; no open redirect.
    wp_redirect($cfg['issuer'].'/oauth/authorize?'.http_build_query($params,'','&',PHP_QUERY_RFC3986),302,'Habitar');
    exit;
}
function hbcui_json($response) {
    if (is_wp_error($response)||wp_remote_retrieve_response_code($response)!==200) throw new RuntimeException('invalid_response');
    $body=wp_remote_retrieve_body($response);
    if (!is_string($body)||strlen($body)>65536) throw new RuntimeException('invalid_body');
    $json=json_decode($body);
    if (!is_object($json)) throw new RuntimeException('invalid_json');
    return $json;
}
function hbcui_exchange($cfg,$code,$tx) {
    require_once __DIR__.'/vendor/autoload.php';
    $result=hbcui_json(wp_safe_remote_post($cfg['issuer'].'/oauth/token',[
        'timeout'=>15,'redirection'=>0,'sslverify'=>true,'limit_response_size'=>65536,
        'headers'=>['Authorization'=>'Basic '.base64_encode(rawurlencode($cfg['id']).':'.rawurlencode($cfg['secret'])),
            'Content-Type'=>'application/x-www-form-urlencoded'],
        'body'=>['grant_type'=>'authorization_code','code'=>$code,'redirect_uri'=>$cfg['callback'],'code_verifier'=>$tx->verifier]
    ]));
    if (!is_string($result->id_token??null)||!is_string($result->access_token??null)) throw new RuntimeException('missing_tokens');
    // Use established JOSE library for cryptographic validation: never accept a self-signed or HS token.
    $jwk=hbcui_json(wp_safe_remote_get($cfg['issuer'].'/.well-known/jwks.json',[
        'timeout'=>10,'redirection'=>0,'sslverify'=>true,'limit_response_size'=>65536]));
    $keys=json_decode(wp_json_encode($jwk),true);
    if (!is_array($keys['keys']??null)) throw new RuntimeException('missing_keys');
    $keys['keys']=array_values(array_filter($keys['keys'],static function($k){
        return (($k['alg']??'')==='ES256'&&($k['kty']??'')==='EC'&&($k['crv']??'')==='P-256')||
            (($k['alg']??'')==='RS256'&&($k['kty']??'')==='RSA');
    }));
    if (!$keys['keys']) throw new RuntimeException('no_asymmetric_keys');
    $claims=\Firebase\JWT\JWT::decode($result->id_token,\Firebase\JWT\JWK::parseKeySet($keys));
    $info=hbcui_json(wp_safe_remote_get($cfg['issuer'].'/oauth/userinfo',[
        'timeout'=>10,'redirection'=>0,'sslverify'=>true,'limit_response_size'=>65536,
        'headers'=>['Authorization'=>'Bearer '.$result->access_token]]));
    // Tokens remain in request memory only; never write them to the database, cookie, URL or logs.
    return hbcui_claims_match($claims,$info,$cfg,$tx->nonce,time());
}
function hbcui_callback($cfg) {
    global $wpdb;
    hbcui_headers();
    if (($_SERVER['REQUEST_METHOD']??'')!=='GET') hbcui_error();
    $state=$_GET['state']??'';$browser=$_COOKIE['__Host-hbcui']??'';
    if (!is_string($state)||!preg_match('/^[a-f0-9]{64}$/D',$state)||!is_string($browser)||!preg_match('/^[a-f0-9]{64}$/D',$browser)) hbcui_error();
    $hash=hash('sha256',$state);$cookie_hash=hash('sha256',$browser);
    $tx=$wpdb->get_row($wpdb->prepare('SELECT * FROM '.hbcui_table('transactions').' WHERE state_hash=%s',$hash));
    if (!$tx||!hash_equals($tx->cookie_hash,$cookie_hash)||(int)$tx->expires<time()) hbcui_error();
    // Consume exactly once even on an error response; a concurrent request cannot replay the code.
    if ($wpdb->query($wpdb->prepare('DELETE FROM '.hbcui_table('transactions').' WHERE state_hash=%s AND cookie_hash=%s AND expires>=%d',$hash,$cookie_hash,time()))!==1) hbcui_error();
    hbcui_cookie('',time()-3600);
    $code=$_GET['code']??'';
    if (isset($_GET['error'])||!is_string($code)||$code===''||strlen($code)>2048||!preg_match('/^[A-Za-z0-9._~-]+$/D',$code)) hbcui_error();
    if ($tx->mode==='link') {
        $user=wp_get_current_user();
        if (!hbcui_eligible($user)||$user->ID!==(int)$tx->wp_user_id||!hash_equals($tx->session_hash,hash('sha256',wp_get_session_token()))) hbcui_error();
    } elseif ($tx->mode!=='login'||is_user_logged_in()) hbcui_error();
    try { $identity=hbcui_exchange($cfg,$code,$tx); } catch (Throwable $e) { hbcui_error(); }
    if (!$identity) hbcui_error();
    if ($tx->mode==='link') {
        if (!hbcui_record_link($user,$identity['subject'],$identity['email'])) hbcui_error();
    } else {
        $id=hbcui_resolve_link($identity['subject'],$identity['email']);
        if (!$id) hbcui_error();
        // A session is issued only for the exact existing WP member; never copy roles or grants.
        $short=static function(){return 3600;};add_filter('auth_cookie_expiration',$short,PHP_INT_MAX);
        wp_set_current_user($id);wp_set_auth_cookie($id,false,true);remove_filter('auth_cookie_expiration',$short,PHP_INT_MAX);
        $user=get_userdata($id);do_action('wp_login',$user->user_login,$user);
    }
    wp_safe_redirect(home_url('/meus-materiais/'),303);exit;
}
add_action('template_redirect',static function(){
    $path=parse_url($_SERVER['REQUEST_URI']??'',PHP_URL_PATH);
    $start=parse_url(home_url('/habitar-conta/iniciar/'),PHP_URL_PATH);
    $callback=parse_url(home_url('/habitar-conta/retorno/'),PHP_URL_PATH);
    if (!in_array($path,[$start,$callback],true)) return;
    hbcui_headers();$cfg=hbcui_config();if (!$cfg) hbcui_error();
    global $wpdb; $wpdb->suppress_errors(true);
    $path===$start?hbcui_start($cfg):hbcui_callback($cfg);
},-100);
add_shortcode('hbc_conta_habitar',static function(){
    if (!hbcui_config()) return '';
    $logged=is_user_logged_in();
    if ($logged&&!hbcui_eligible(wp_get_current_user())) return '';
    $mode=$logged?'link':'login';
    return '<form method="post" action="'.esc_url(home_url('/habitar-conta/iniciar/','https')).'">'
        .wp_nonce_field('hbcui_'.$mode,'_wpnonce',true,false)
        .'<input type="hidden" name="mode" value="'.esc_attr($mode).'">'
        .($logged?'<p>Vincule sua conta do aplicativo ao cadastro atual. Seus materiais e permissões não serão alterados.</p>':'')
        .'<button type="submit">'.($logged?'Vincular minha Conta Habitar':'Entrar com Conta Habitar').'</button></form>';
});
