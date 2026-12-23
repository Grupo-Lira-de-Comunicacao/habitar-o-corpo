// Offline test against actual WordPress in the existing Playground harness.
// Usage from workspace root: node habitar-conta-unica/scripts/test-habitar-wp-bridge.mjs
import fs from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const harness=path.resolve(process.env.HBC_WP_HARNESS || path.resolve(repo,'../habitar-pedidos/.runtime'));
const legacy=path.resolve(process.env.HBC_LEGACY_PLUGIN || path.join(harness,'../hbc-membros-v0.3.3.php'));
const require=createRequire(path.join(harness,'package.json'));
const {loadNodeRuntime}=await import(require.resolve('@php-wasm/node'));
const {bootWordPressAndRequestHandler}=await import(require.resolve('@wp-playground/wordpress'));
const base=path.join(harness,'node_modules/@wp-playground/wordpress-builds/src');
const wpZip=new File([fs.readFileSync(path.join(base,'wordpress/wp-6.5.zip'))],'wordpress.zip');
const sqliteZip=new File([fs.readFileSync(path.join(base,'sqlite-database-integration/sqlite-database-integration.zip'))],'sqlite.zip');
const handler=await bootWordPressAndRequestHandler({
  createPhpRuntime:()=>loadNodeRuntime('8.3',{emscriptenOptions:{processId:456}}),
  phpVersion:'8.3',siteUrl:'https://hbc.test',wordPressZip:wpZip,sqliteIntegrationPluginZip:sqliteZip,
  maxPhpInstances:1,wordpressInstallMode:'install-from-existing-files-if-needed',
  constants:{WP_DEBUG:true,WP_DEBUG_DISPLAY:true,DISABLE_WP_CRON:true,WP_HTTP_BLOCK_EXTERNAL:true}
});
const php=await handler.getPrimaryPhp();
try {
  php.writeFile('/bridge.php',fs.readFileSync(path.join(repo,'wordpress/hbc-conta-unica/hbc-conta-unica.php')));
  php.writeFile('/legacy.php',fs.readFileSync(legacy));
  const result=await php.run({code:`<?php
require '/wordpress/wp-load.php'; require '/legacy.php'; require '/bridge.php';
function check_ui($ok,$label) {if(!$ok) throw new Exception($label); echo "PASS: ".$label."\\n";}
add_role(HBC_ROLE,'Membro Habitar o Corpo',['read'=>true]);
hbcui_install();
$m=wp_insert_user(['user_login'=>'member_test','user_email'=>'member@example.test','user_pass'=>'fake-password-used-only-in-tests','role'=>HBC_ROLE]);
$n=wp_insert_user(['user_login'=>'other_test','user_email'=>'other@example.test','user_pass'=>'fake-password-used-only-in-tests','role'=>HBC_ROLE]);
$a=wp_insert_user(['user_login'=>'admin_test','user_email'=>'admin@example.test','user_pass'=>'fake-password-used-only-in-tests','role'=>'administrator']);
check_ui(!is_wp_error($m)&&!is_wp_error($n)&&!is_wp_error($a),'fixture created');
$u=get_userdata($m);$v=get_userdata($n);$admin=get_userdata($a);
check_ui(hbcui_config()===null,'disabled by default');
check_ui(hbcui_eligible($u)&&!hbcui_eligible($admin),'member eligible; admin excluded');
$subject='00000000-0000-4000-8000-000000000001';
$second='00000000-0000-4000-8000-000000000002';
$cfg=['issuer'=>'https://exampleproject.supabase.co/auth/v1','id'=>'00000000-0000-4000-8000-000000000003'];
$now=time();$nonce='test-nonce';
$c=(object)['iss'=>$cfg['issuer'],'sub'=>$subject,'aud'=>$cfg['id'],'nonce'=>$nonce,'iat'=>$now,'exp'=>$now+600,'email'=>'member@example.test'];
$i=(object)['sub'=>$subject,'email_verified'=>true,'email'=>'Member@example.test'];
check_ui(hbcui_claims_match($c,$i,$cfg,$nonce,$now)===['subject'=>$subject,'email'=>'member@example.test'],'verified claims exact');
foreach(['iss'=>'https://invalid.example.test','aud'=>'wrong-client','nonce'=>'wrong-nonce','sub'=>'bad','exp'=>$now-1] as $key=>$value){$bad=clone $c;$bad->$key=$value;check_ui(!hbcui_claims_match($bad,$i,$cfg,$nonce,$now),'invalid '.$key.' denied');}
$bad=clone $i;$bad->email_verified=false;check_ui(!hbcui_claims_match($c,$bad,$cfg,$nonce,$now),'unverified email denied');
$bad=clone $i;$bad->sub=$second;check_ui(!hbcui_claims_match($c,$bad,$cfg,$nonce,$now),'subject mismatch denied');
check_ui(hbcui_resolve_link($subject,'member@example.test')===0,'email alone never authorizes login');
check_ui(!hbcui_record_link($admin,$subject,'admin@example.test'),'administrator never linked');
check_ui(!hbcui_record_link($u,$subject,'wrong@example.test'),'wrong email never linked');
check_ui(hbcui_record_link($u,$subject,'member@example.test'),'existing member linked after verified identity');
check_ui(hbcui_resolve_link($subject,'member@example.test')===$m,'resolved original member ID');
check_ui(!hbcui_record_link($v,$subject,'other@example.test'),'duplicate subject denied');
check_ui(!hbcui_record_link($u,$second,'member@example.test'),'replacement subject denied');
check_ui(hbcui_resolve_link($subject,'wrong@example.test')===0,'changed email denied');
update_user_meta($m,HBC_BLOCK,1);check_ui(hbcui_resolve_link($subject,'member@example.test')===0,'blocked member denied');delete_user_meta($m,HBC_BLOCK);
global $wpdb;$wpdb->update(hbcui_table('links'),['revoked'=>1],['wp_user_id'=>$m]);
check_ui(hbcui_resolve_link($subject,'member@example.test')===0,'revoked mapping denied');
check_ui(!hbcui_record_link($u,$subject,'member@example.test'),'revocation cannot be bypassed');
check_ui(!get_user_meta($m,HBC_GRANTS,true)&&!hbc_vip_is_active($m),'no course or VIP authorization granted');
check_ui((array)get_userdata($m)->roles===['hbc_member'],'WP role preserved');
echo "HABITAR WP BRIDGE POLICY PASSED";
`});
  const output=new TextDecoder().decode(result.bytes);
  console.log(output);
  if(result.errors||!output.includes('HABITAR WP BRIDGE POLICY PASSED')) {console.error(result.errors);process.exitCode=1}
} finally { await php.exit() }
