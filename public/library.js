// Habitar o Corpo — private learning library. Authorization is enforced by Supabase RLS.
const BUCKET = "joelma-library-private";
const TABLE = "joelma_library_items";
const GRANTS = "joelma_library_grants";
const VIP = "joelma_library_vip_grants";
const MIME = { video: ["video/mp4"], pdf: ["application/pdf"], image: ["image/jpeg","image/png","image/webp"] };
const LABELS = {text:"Leitura",video:"Vídeo",pdf:"PDF",image:"Imagem"};
const STATUS = {draft:"Rascunho",published:"Publicado",archived:"Arquivado"};

export function createLibrary({authClient, getState, escapeHtml}) {
  const e = escapeHtml;
  let revision = 0;
  function page() {
    const state = getState();
    if (!state.client || (state.client.active === false && !state.admin)) {
      return `<section class="auth-layout"><div class="form-shell auth-card"><p class="eyebrow">Minha biblioteca</p><h1>Acesse seus materiais</h1><p>Entre com a mesma conta utilizada para agendar. Aulas, leituras e conteúdos reservados só aparecem após liberação individual.</p><button class="gold-btn" data-route="entrar">Entrar na minha conta</button><button class="ghost-btn" data-route="criar-conta">Criar conta</button></div></section>`;
    }
    return `<section class="page-title"><p class="eyebrow">Minha biblioteca</p><h1>Meus materiais</h1><p>Aulas, leituras e conteúdos liberados para sua conta.</p><button class="ghost-btn" data-route="minha-conta">Minha conta</button></section><section class="form-shell" id="privateLibraryRoot" aria-live="polite"><p>Carregando biblioteca segura...</p></section>`;
  }
  function expired(row) { return Boolean(row.revoked_at || (row.expires_at && new Date(row.expires_at).getTime() <= Date.now())); }
  function options(items, label) { return items.map(i=>`<option value="${e(i.id)}">${e(label(i))}</option>`).join(""); }
  function adminPanel(items, grants, vipGrants, clients) {
    const active = clients.filter(c=>c.active !== false);
    const people = new Map(clients.map(c=>[c.id,c.name || c.email || "Cliente"]));
    const content = new Map(items.map(i=>[i.id,i.title]));
    const grantRows = [...grants.map(g=>({...g,title:content.get(g.item_id)||"Material"})),...vipGrants.map(g=>({...g,title:"Coleção VIP"}))];
    return `<section class="champagne-section"><div><h2>Gerenciar biblioteca</h2><p>O envio usa armazenamento privado. Publicação e concessão de acesso são operações separadas.</p>
    <form id="privateLibraryCreate" class="form-shell">
      <label>Título<input name="title" required maxlength="200"></label>
      <label>Descrição<textarea name="description" maxlength="3000"></textarea></label>
      <label>Área<select name="collection"><option value="course">Cursos e leituras</option><option value="vip">Coleção VIP</option></select></label>
      <label>Formato<select name="kind"><option value="text">Texto</option><option value="video">Vídeo MP4</option><option value="pdf">PDF</option><option value="image">Imagem</option></select></label>
      <label>Texto<textarea name="text" maxlength="100000"></textarea></label>
      <label>Arquivo privado<input name="file" type="file" accept="video/mp4,application/pdf,image/jpeg,image/png,image/webp"></label>
      <button class="gold-btn" type="submit">Salvar rascunho</button><p class="form-message" data-library-message></p>
    </form>
    <h3>Publicação e acervo</h3>
    <div class="stack-list">${items.map(i=>`<div class="card"><strong>${e(i.title)}</strong><p>${e(i.collection==="vip"?"VIP":"Curso")} · ${e(LABELS[i.kind]||i.kind)} · ${e(STATUS[i.status]||i.status)}</p>${i.legacy_wp_id?`<small>Registro de origem no WordPress: ${e(String(i.legacy_wp_id))}</small>`:""}<details><summary>Editar material</summary><form data-library-edit="${e(i.id)}"><label>Título<input name="title" maxlength="200" required value="${e(i.title)}"></label><label>Descrição<textarea name="description" maxlength="3000">${e(i.description)}</textarea></label>${i.kind==="text"?`<label>Texto<textarea name="text" maxlength="100000">${e(i.text_content)}</textarea></label>`:""}<button type="submit" class="ghost-btn">Salvar alterações</button></form></details><div class="inline-actions"><button class="ghost-btn" type="button" data-library-status="${e(i.id)}" data-next="${i.status==="published"?"archived":"published"}" ${i.status!=="published"&&!(i.kind==="text"?i.text_content?.trim():i.object_path)?"disabled":""}>${i.status==="published"?"Arquivar":"Publicar"}</button>${i.kind!=="text"&&!i.object_path?`<form data-library-attach="${e(i.id)}"><label>Arquivo privado<input name="file" type="file" required accept="video/mp4,application/pdf,image/jpeg,image/png,image/webp"></label><button class="ghost-btn" type="submit">Anexar</button></form>`:""}</div></div>`).join("")||"<p>Nenhum item cadastrado.</p>"}</div>
    <form class="form-shell" id="privateLibraryGrant">
      <h3>Liberar ou revogar acesso</h3>
      <label>Cliente ativo<select name="user" required><option value="">Selecione</option>${options(active,c=>c.name||c.email)}</select></label>
      <label>Conteúdo<select name="resource" required><option value="vip">Coleção VIP</option>${options(items.filter(i=>i.collection==="course"),i=>i.title)}</select></label>
      <label>Prazo<select name="days"><option value="30">30 dias</option><option value="90">90 dias</option><option value="365">365 dias</option><option value="0">Sem prazo</option></select></label>
      <div class="inline-actions"><button class="gold-btn" name="action" value="grant" type="submit" ${!active.length?"disabled":""}>Liberar</button><button class="ghost-btn" name="action" value="revoke" type="submit" ${!active.length?"disabled":""}>Revogar</button></div><p class="form-message" data-library-message></p>
    </form><h3>Autorizações registradas</h3>
    ${grantRows.map(g=>`<p>${e(people.get(g.user_id)||"Conta")} · ${e(g.title)} · ${expired(g)?"Encerrada":g.expires_at?"Até "+e(new Date(g.expires_at).toLocaleDateString("pt-BR")):"Sem prazo"}</p>`).join("")||"<p>Nenhuma autorização registrada.</p>"}
    </div></section>`;
  }
  function itemCards(items) {
    return `<div class="media-grid">${items.map(i=>`<article class="media-card"><span>${e(i.collection==="vip"?"Acervo VIP":"Cursos e leituras")} · ${e(LABELS[i.kind]||i.kind)}</span><h3>${e(i.title)}</h3><p>${e(i.description)}</p><button class="gold-btn" type="button" data-library-open="${e(i.id)}">Acessar material</button><div data-library-result="${e(i.id)}" aria-live="polite"></div></article>`).join("")||'<p class="empty-state">Nenhum material liberado no momento. A equipe poderá liberar conteúdos diretamente para sua conta.</p>'}</div>`;
  }
  async function query(result) { const {data,error}=await result; if(error) throw error; return data; }
  function privatePath(id,file) {
    const ext = { "video/mp4":"mp4","application/pdf":"pdf","image/jpeg":"jpg","image/png":"png","image/webp":"webp" }[file.type];
    if(!ext) throw new Error("unsupported_file");
    return `${id}/${crypto.randomUUID()}.${ext}`;
  }
  async function attach(id,kind,file) {
    if(!file?.size || !MIME[kind]?.includes(file.type)) throw new Error("invalid_file");
    const path = privatePath(id,file);
    await query(authClient.storage.from(BUCKET).upload(path,file,{upsert:false,contentType:file.type}));
    await query(authClient.from(TABLE).update({object_path:path,updated_at:new Date().toISOString()}).eq("id",id).select("id").single());
  }
  async function refresh() {
    const root = document.querySelector("#privateLibraryRoot");
    if(!root) return;
    const rev=++revision;
    const state=getState();
    const userId=state.client?.id;
    const admin=Boolean(state.admin);
    const current=()=>root.isConnected&&rev===revision&&getState().client?.id===userId;
    try {
      const items=await query(authClient.from(TABLE).select("id,title,description,collection,kind,status,text_content,object_path,legacy_wp_id").order("created_at",{ascending:false}));
      let grants=[],vipGrants=[];
      if(admin) [grants,vipGrants]=await Promise.all([query(authClient.from(GRANTS).select("user_id,item_id,expires_at,revoked_at")),query(authClient.from(VIP).select("user_id,expires_at,revoked_at"))]);
      if(!current())return;
      root.innerHTML=itemCards(items.filter(i=>i.status==="published"))+(admin?adminPanel(items,grants,vipGrants,state.adminClients||[]):"");
      const byId=new Map(items.map(i=>[i.id,i]));
      root.querySelectorAll("[data-library-open]").forEach(button=>button.addEventListener("click",async()=>{
        const item=byId.get(button.dataset.libraryOpen);
        const target=root.querySelector('[data-library-result="'+button.dataset.libraryOpen+'"]');
        if(!item||!target)return;
        target.textContent="Verificando acesso...";
        try{
          // RLS is checked again before content is exposed; no public file URLs are stored.
          const fresh=await query(authClient.from(TABLE).select("kind,text_content,object_path").eq("id",item.id).eq("status","published").single());
          if(!current())return;
          if(fresh.kind==="text"){target.textContent=fresh.text_content;target.style.whiteSpace="pre-wrap";return;}
          if(!fresh.object_path)throw new Error("missing_file");
          const result=await query(authClient.storage.from(BUCKET).createSignedUrl(fresh.object_path,120));
          if(!current())return;
          const url=new URL(result.signedUrl);
          if(url.protocol!=="https:" || url.hostname!=="onrmaojjvcbqbgwuhzwq.supabase.co")throw new Error("untrusted_url");
          target.replaceChildren();
          const link=document.createElement("a");link.href=url.href;link.target="_blank";link.rel="noopener noreferrer";link.textContent="Abrir arquivo privado (link temporário)";link.className="gold-btn link-btn";target.append(link);
        }catch{if(current())target.textContent="Acesso indisponível ou autorização expirada.";}
      }));
      if(!admin)return;
      root.querySelector("#privateLibraryCreate")?.addEventListener("submit",async event=>{
        event.preventDefault();const form=event.currentTarget;const message=form.querySelector("[data-library-message]");
        const data=new FormData(form);const btn=form.querySelector("button[type=submit]");btn.disabled=true;message.textContent="Salvando...";
        try{
          const kind=String(data.get("kind"));
          const item=await query(authClient.from(TABLE).insert({title:String(data.get("title")).trim(),description:String(data.get("description")).trim(),collection:String(data.get("collection")),kind,status:"draft",text_content:kind==="text"?String(data.get("text")):""}).select("id").single());
          const file=data.get("file");if(kind!=="text"&&file?.size)await attach(item.id,kind,file);
          if(current())await refresh();
        }catch{if(current())message.textContent="Não foi possível concluir. O rascunho, se criado, permanece protegido."; }
        finally{btn.disabled=false;}
      });
      root.querySelectorAll("[data-library-edit]").forEach(form=>form.addEventListener("submit",async event=>{
        event.preventDefault();const item=byId.get(form.dataset.libraryEdit);const btn=form.querySelector("button[type=submit]");btn.disabled=true;const data=new FormData(form);
        try{const row={title:String(data.get("title")).trim(),description:String(data.get("description")).trim(),updated_at:new Date().toISOString()};if(item.kind==="text")row.text_content=String(data.get("text"));await query(authClient.from(TABLE).update(row).eq("id",item.id).select("id").single());if(current())await refresh();}
        catch{if(current())alert("Não foi possível salvar as alterações.");}
        finally{btn.disabled=false;}
      }));
      root.querySelectorAll("[data-library-attach]").forEach(form=>form.addEventListener("submit",async event=>{
        event.preventDefault();const item=byId.get(form.dataset.libraryAttach);const btn=form.querySelector("button[type=submit]");btn.disabled=true;
        try{await attach(item.id,item.kind,new FormData(form).get("file"));if(current())await refresh();}
        catch{if(current())alert("Não foi possível anexar o arquivo privado.");}
        finally{btn.disabled=false;}
      }));
      root.querySelectorAll("[data-library-status]").forEach(btn=>btn.addEventListener("click",async()=>{
        btn.disabled=true;
        try{await query(authClient.from(TABLE).update({status:btn.dataset.next,updated_at:new Date().toISOString()}).eq("id",btn.dataset.libraryStatus).select("id").single());if(current())await refresh();}
        catch{if(current())alert("Não foi possível alterar a publicação.");}
        finally{btn.disabled=false;}
      }));
      root.querySelector("#privateLibraryGrant")?.addEventListener("submit",async event=>{
        event.preventDefault();const form=event.currentTarget;const message=form.querySelector("[data-library-message]");
        const data=new FormData(form);const user=String(data.get("user"));const resource=String(data.get("resource"));const days=Number(data.get("days"));const action=event.submitter?.value;
        if(!["grant","revoke"].includes(action)||![0,30,90,365].includes(days))return;
        if(!(state.adminClients||[]).some(c=>c.id===user&&c.active!==false))return;
        const expires_at=days?new Date(Date.now()+days*86400000).toISOString():null;
        const row={user_id:user,expires_at,revoked_at:action==="revoke"?new Date().toISOString():null};
        if(resource!=="vip") row.item_id=resource;
        const btn=event.submitter;btn.disabled=true;message.textContent="Salvando...";
        try{await query(authClient.from(resource==="vip"?VIP:GRANTS).upsert(row,{onConflict:resource==="vip"?"user_id":"user_id,item_id"}).select("user_id").single());if(current())await refresh();}
        catch{if(current())message.textContent="Não foi possível salvar a autorização.";}
        finally{btn.disabled=false;}
      });
    }catch{
      if(current())root.innerHTML='<p class="empty-state">A biblioteca não está disponível agora. Nenhum conteúdo foi exposto.</p>';
    }
  }
  return {render:page,bind:refresh};
}
