/* Financeiro (Empresa + Pessoal): Lançamentos, Categorias e Cartões de Crédito.
   Usa as tabelas fin_categorias, fin_cartoes e fin_transacoes (supabase/financeiro.sql).
   Empresa = só administradores. Pessoal = só quem criou. A segurança é do banco (RLS); a tela só reflete isso. */
(function(){
  const E=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const BRL=n=>Number(n||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
  const MESES=['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
  const pad=n=>String(n).padStart(2,'0');
  const hojeYM=()=>{const d=new Date();return d.getFullYear()+'-'+pad(d.getMonth()+1)};
  const hojeISO=()=>{const d=new Date();return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())};
  const ultimoDia=(y,m)=>new Date(y,m,0).getDate();
  const addMes=(ym,k)=>{let [y,m]=ym.split('-').map(Number);m+=k;while(m>12){m-=12;y++}while(m<1){m+=12;y--}return y+'-'+pad(m)};
  const nomeMes=ym=>{const [y,m]=ym.split('-').map(Number);return MESES[m-1]+' '+y};
  const dataBR=iso=>{const p=String(iso||'').split('-');return p.length===3?p[2]+'/'+p[1]+'/'+p[0]:''};
  const uuid=()=>(crypto&&crypto.randomUUID)?crypto.randomUUID():'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{const r=Math.random()*16|0;return (c==='x'?r:(r&3|8)).toString(16)});
  const parseVal=s=>{let t=String(s||'').replace(/[^\d,.-]/g,'');if(t.includes(',')){t=t.replace(/\./g,'').replace(',','.')}const n=parseFloat(t);return isFinite(n)?Math.round(n*100)/100:NaN};
  const fmtIn=n=>Number(n||0).toFixed(2).replace('.',',');
  const adm=()=>typeof isAdm==='function'?isAdm():window.GS_ADMIN!==false;
  const sbc=()=>window.GS_CLOUD&&GS_CLOUD.client&&GS_CLOUD.client();
  const say=m=>{if(typeof toast==='function')toast(m);else alert(m)};

  const CATS_PADRAO={
    pessoal:[['Salário','receita'],['Outras receitas','receita'],['Alimentação','despesa'],['Moradia','despesa'],['Transporte','despesa'],['Saúde','despesa'],['Educação','despesa'],['Lazer','despesa'],['Cartão de crédito','despesa'],['Outras despesas','despesa']],
    empresa:[['Faturamento','receita'],['Outras receitas','receita'],['Combustível','despesa'],['Insumos','despesa'],['Comissões','despesa'],['Diárias técnicas','despesa'],['Salários','despesa'],['Manutenção','despesa'],['Impostos','despesa'],['Outras despesas','despesa']]
  };

  const FNX={escopo:'pessoal',mes:hojeYM(),tipo:'',ctipo:'despesa',q:'',cat:'',cats:[],cartoes:[],trans:[],ok:{base:'',trans:'',dash:'',cart:'',fat:''},busy:{base:false,trans:false,dash:false,cart:false,fat:false},hist:[],cpend:[],fat:[],cartaoSel:null,fm:'',menu:null,drw:null,dlg:null,erro:''};
  window.FNX=FNX;

  FNX.escopoOk=()=>{if(!adm()&&FNX.escopo==='empresa')FNX.escopo='pessoal';return FNX.escopo};
  const nomeTipo=()=>FNX.tipo==='receita'?'Receitas':FNX.tipo==='despesa'?'Despesas':'Lançamentos';
  const nomeLanc=()=>nomeTipo()+' '+(FNX.escopoOk()==='empresa'?'Empresa':'Pessoal');
  FNX.title=()=>{const t=ui.tab,lado=FNX.escopoOk()==='empresa'?'Empresa':'Pessoal';
    if(t==='fin-cat'||t==='fin-cart'||t==='fin-dash')return 'Financeiro › '+(t==='fin-cat'?'Categorias':t==='fin-cart'?('Cartões de Crédito'+((FNX.cartaoSel&&cartao(FNX.cartaoSel))?' › '+cartao(FNX.cartaoSel).nome:'')):'Dashboard')+' · '+lado;
    return 'Financeiro › '+nomeLanc()};

  /* ---------- dados ---------- */
  async function carregarBase(){
    const sb=sbc();if(!sb)return;const esc=FNX.escopoOk(),k=esc;
    if(FNX.busy.base)return;FNX.busy.base=true;
    try{
      const [c,k2]=await Promise.all([sb.from('fin_categorias').select('*').eq('escopo',esc).order('nome'),sb.from('fin_cartoes').select('*').eq('escopo',esc).order('nome')]);
      if(c.error)throw c.error;if(k2.error)throw k2.error;
      FNX.cats=c.data||[];FNX.cartoes=k2.data||[];FNX.ok.base=k;FNX.erro='';
    }catch(e){FNX.erro='Não foi possível carregar o financeiro. '+(e.message||'');FNX.ok.base=k}
    FNX.busy.base=false;render();
  }
  async function carregarTrans(){
    const sb=sbc();if(!sb)return;const esc=FNX.escopoOk(),k=esc+'|'+FNX.mes;
    if(FNX.busy.trans)return;FNX.busy.trans=true;
    const [y,m]=FNX.mes.split('-').map(Number);
    try{
      const r=await sb.from('fin_transacoes').select('*').eq('escopo',esc).gte('data',addMes(FNX.mes,-2)+'-01').lte('data',FNX.mes+'-'+pad(ultimoDia(y,m))).order('data',{ascending:false}).order('criado_em',{ascending:false});
      if(r.error)throw r.error;FNX.trans=r.data||[];FNX.erro='';
    }catch(e){FNX.erro='Não foi possível carregar os lançamentos. '+(e.message||'')}
    FNX.ok.trans=k;FNX.busy.trans=false;render();
  }
  async function carregarDash(){
    const sb=sbc();if(!sb)return;const esc=FNX.escopoOk(),k=esc+'|'+FNX.mes;
    if(FNX.busy.dash)return;FNX.busy.dash=true;
    const [y,m]=FNX.mes.split('-').map(Number);
    try{
      const r=await sb.from('fin_transacoes').select('*').eq('escopo',esc).gte('data',addMes(FNX.mes,-7)+'-01').lte('data',FNX.mes+'-'+pad(ultimoDia(y,m))).order('data',{ascending:true});
      if(r.error)throw r.error;FNX.hist=r.data||[];FNX.erro='';
    }catch(e){FNX.erro='Não foi possível carregar o dashboard. '+(e.message||'')}
    FNX.ok.dash=k;FNX.busy.dash=false;render();
  }
  function garantirDash(){
    const esc=FNX.escopoOk();
    if(FNX.ok.base!==esc&&!FNX.busy.base)carregarBase();
    if(FNX.ok.dash!==esc+'|'+FNX.mes&&!FNX.busy.dash)carregarDash();
    return FNX.ok.base===esc&&FNX.ok.dash===esc+'|'+FNX.mes;
  }
  function garantir(precisaTrans){
    const esc=FNX.escopoOk();
    if(FNX.ok.base!==esc&&!FNX.busy.base)carregarBase();
    if(precisaTrans&&FNX.ok.trans!==esc+'|'+FNX.mes&&!FNX.busy.trans)carregarTrans();
    return FNX.ok.base===esc&&(!precisaTrans||FNX.ok.trans===esc+'|'+FNX.mes);
  }
  const recarregar=async(t)=>{FNX.ok.base='';if(t)FNX.ok.trans='';FNX.ok.dash='';FNX.ok.cart='';FNX.ok.fat='';render()};
  const cat=id=>FNX.cats.find(c=>c.id===id);
  const cartao=id=>FNX.cartoes.find(c=>c.id===id);

  /* ---------- partes comuns da tela ---------- */
  const cor=()=>'var(--navy)';
  /* topo único: nome da tela + Empresa/Pessoal | mês | botão principal */
  function seletorEsc(){
    const esc=FNX.escopoOk(),aberto=FNX.menu==='esc',nomes={empresa:'Empresa',pessoal:'Pessoal'};
    if(!adm())return `<span class="pill" style="background:var(--navy-soft);color:var(--navy);font-size:13px;padding:7px 12px">Pessoal · só você vê</span>`;
    const it=v=>`<button type="button" class="esc-item" role="menuitem" data-fin="escopo" data-v="${v}" style="display:block;width:100%;text-align:left;border:0;font:inherit;padding:10px 12px;border-radius:8px;font-size:15px;cursor:pointer;color:${esc===v?'var(--navy)':'var(--ink)'};background:${esc===v?'var(--navy-soft)':'transparent'};font-weight:${esc===v?700:400}">${esc===v?'✓ ':''}${nomes[v]}</button>`;
    return `<span style="position:relative;display:inline-block"><button class="btn" data-fin="menu" data-v="esc" aria-haspopup="menu" aria-expanded="${aberto}" aria-label="Financeiro: ${nomes[esc]}. Trocar" style="padding:8px 14px;font-size:14px;font-weight:700;color:var(--navy);background:var(--navy-soft);border-color:transparent;display:inline-flex;align-items:center;gap:8px"><span>${nomes[esc]}</span><span aria-hidden="true">▾</span></button>${aberto?`<div class="esc-menu" role="menu" style="position:absolute;top:calc(100% + 4px);left:0;min-width:170px;background:var(--card,#fff);border:1px solid var(--line);border-radius:10px;box-shadow:0 8px 24px rgba(0,0,0,.18);padding:6px;z-index:50">${it('empresa')}${it('pessoal')}</div>`:''}</span>`;
  }
  const linhaTopo=h=>`<div class="fin-topo" style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin:0 0 14px">${h}</div>`;
  const tituloTopo=t=>`<h2 style="margin:0;font-size:22px;color:var(--ink)">${t}</h2>`;
  function cabecalho(titulo,acao,comMes){
    const mes=comMes?`<span style="display:inline-flex;align-items:center;gap:4px"><button class="btn sm" data-fin="mes" data-v="-1" aria-label="Mês anterior">‹</button><b style="min-width:132px;text-align:center">${nomeMes(FNX.mes)}</b><button class="btn sm" data-fin="mes" data-v="1" aria-label="Próximo mês">›</button></span>`:'';
    return linhaTopo(`${tituloTopo(titulo)}${seletorEsc()}<span style="flex:1"></span>${mes}${acao?`<button class="btn pri" data-fin="${acao.a}">${acao.l}</button>`:''}`);
  }
  const aviso=()=>FNX.erro?`<div class="err" role="alert" style="margin-bottom:10px">${E(FNX.erro)}</div>`:'';
  const carregando=()=>`<div class="card"><div class="muted" style="padding:20px;text-align:center">Carregando…</div></div>`;
  const vazio=t=>`<div class="muted" style="padding:24px;text-align:center">${t}</div>`;

  /* ---------- Lançamentos ---------- */
  function optCat(){
    const g=(t,n)=>{const l=FNX.cats.filter(c=>c.tipo===t);return l.length&&(!FNX.tipo||FNX.tipo===t)?`<optgroup label="${n}">${l.map(c=>`<option value="${c.id}"${FNX.cat===c.id?' selected':''}>${E(c.nome)}</option>`).join('')}</optgroup>`:''};
    return `<option value="">Todas as categorias</option>${g('despesa','Despesas')}${g('receita','Receitas')}`;
  }
  /* despesas de cartão viram uma linha por fatura (no mês do vencimento) */
  function efetivas(rows,ym){
    const out=[],grp={};
    rows.forEach(t=>{
      const c=t.cartao_id&&t.tipo==='despesa'?cartao(t.cartao_id):null;
      if(c){const M=fatM(t.data,c),k=c.id+'|'+M;(grp[k]=grp[k]||{c,M,L:[]}).L.push(t);return}
      if(t.data.slice(0,7)===ym)out.push(t);
    });
    Object.values(grp).forEach(g=>{
      const ven=fatVence(g.M,g.c)||fatFecha(g.M,g.c);if(ven.slice(0,7)!==ym)return;
      out.push({id:'fat:'+g.c.id+':'+g.M,agrupado:true,n:g.L.length,cartao_id:g.c.id,fat:g.M,ids:g.L.filter(x=>x.situacao==='pendente').map(x=>x.id),data:ven,descricao:'Cartão '+g.c.nome,tipo:'despesa',valor:g.L.reduce((a,x)=>a+Number(x.valor),0),situacao:g.L.every(x=>x.situacao==='pago')?'pago':'pendente',categoria_id:null,repeticao:'unica'});
    });
    return out.sort((a,b)=>a.data<b.data?1:a.data>b.data?-1:0);
  }
  // quem recebeu ou pagou: aparece embaixo da descrição quando é diferente dela
  const igualTx=x=>String(x||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\s+/g,' ').trim().toLowerCase();
  const quem=t=>t.favorecido&&igualTx(t.favorecido)!==igualTx(t.descricao)?(t.tipo==='receita'?'de ':'para ')+t.favorecido:'';
  const quemHtml=t=>{const q=quem(t);return q?`<div class="muted" style="font-size:12px;font-weight:400;margin-top:2px">${E(q)}</div>`:''};
  function listaFiltrada(){
    const q=FNX.q.trim().toLowerCase();
    // com categoria escolhida, a linha agrupada do cartão soma só as compras daquela categoria
    const base=FNX.cat?FNX.trans.filter(t=>t.categoria_id===FNX.cat):FNX.trans;
    return efetivas(base,FNX.mes).filter(t=>(!FNX.tipo||t.tipo===FNX.tipo)&&(!q||(String(t.descricao)+' '+(t.favorecido||'')).toLowerCase().includes(q)));
  }
  // rodapé da lista: total do que está filtrado
  function totalLista(L){
    if(!L.length)return '';
    const s=f=>L.filter(f).reduce((a,t)=>a+Number(t.valor),0),R=s(t=>t.tipo==='receita'),D=s(t=>t.tipo==='despesa'),K=s(t=>t.agrupado);
    const nK=L.reduce((a,t)=>a+(t.agrupado?t.n:0),0),nF=L.filter(t=>!t.agrupado).length,pl=(n,a,b)=>n+' '+(n===1?a:b),ct=FNX.cat&&cat(FNX.cat);
    const v=(l,x,cl,g)=>`<span style="white-space:nowrap">${l} <b style="color:${cl};font-size:${g?20:15}px;margin-left:4px">${x<0?'− ':''}${BRL(Math.abs(x))}</b></span>`;
    const tot=R&&D?v('Receitas',R,'var(--in)')+v('Despesas',D,'var(--out)')+v('Saldo',R-D,'var(--ink)',1):v('Total'+(ct?' '+E(ct.nome):D?' de despesas':' de receitas'),D||R,D?'var(--out)':'var(--in)',1);
    const det=nK&&R?`${pl(nF,'lançamento','lançamentos')} e ${pl(nK,'compra','compras')} no cartão`:nK?[nF?`${pl(nF,'lançamento','lançamentos')} fora do cartão: ${BRL(D-K)}`:'',`${pl(nK,'compra','compras')} no cartão: ${BRL(K)}`].filter(Boolean).join(' · '):pl(nF,'lançamento','lançamentos');
    return `<div class="fin-tot" style="display:flex;flex-wrap:wrap;align-items:baseline;gap:6px 22px;border-top:2px solid var(--line);margin-top:4px;padding:14px 10px 2px;font-size:14px;font-weight:600"><span class="muted" style="flex:1 1 220px;font-size:13px;font-weight:400">${det}</span>${tot}</div>`;
  }
  function vTrans(){
    if(!sbc())return `<div class="card">${vazio('O financeiro precisa da conexão com o banco na nuvem. Se você já está conectado, atualize a página (Ctrl + Shift + R) para baixar a versão nova.')}</div>`;
    const pronto=garantir(true);
    const esc=FNX.escopoOk(),c=cor();
    let cards='',tabela='';
      const seg=(v,l)=>`<button class="btn sm${FNX.tipo===v?' pri':''}" data-fin="tipo" data-v="${v}" aria-pressed="${FNX.tipo===v}" style="padding:8px 14px;${FNX.tipo===v?`background:${c};border-color:${c}`:''}">${l}</button>`;
    if(pronto){
      const EF=efetivas(FNX.trans,FNX.mes);
      const rec=EF.filter(t=>t.tipo==='receita').reduce((s,t)=>s+Number(t.valor),0);
      const des=EF.filter(t=>t.tipo==='despesa').reduce((s,t)=>s+Number(t.valor),0);
      const pag=EF.filter(t=>t.tipo==='despesa'&&t.situacao==='pendente').reduce((s,t)=>s+Number(t.valor),0);
      const st=(l,v,cl)=>`<div class="card stat" style="padding:12px"><div class="l" style="margin:0;font-size:12px">${l}</div><div style="font-size:22px;font-weight:700;color:${cl}">${BRL(v)}</div></div>`;
      cards=`<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,160px),1fr));gap:12px;margin-bottom:12px">${st('Saldo',rec-des,'var(--ink)')}${st('Receitas',rec,'var(--fin-in)')}${st('Despesas',des,'var(--fin-out)')}${st('A pagar',pag,'var(--fin-out)')}</div>`;
      const L=listaFiltrada();
      const linhas=L.map(t=>{
        const ct=cat(t.categoria_id),cr=t.cartao_id&&cartao(t.cartao_id);
        const parc=t.parcela_total?` <span class="muted">${t.parcela_n}/${t.parcela_total}</span>`:'';
        const fx=t.repeticao==='fixa'?' <span class="pill ok" style="font-size:11px">fixa</span>':'';
        const rc=t.tipo==='receita';
        if(t.agrupado)return `<tr><td>${dataBR(t.data)}</td><td><b data-fin="fatAbrir" data-v="${t.cartao_id}" data-fat="${t.fat}" style="cursor:pointer">${E(t.descricao)}</b></td><td>${FNX.cat&&cat(FNX.cat)?E(cat(FNX.cat).nome):'Agrupada cartão'}</td><td class="num out-t"><b>− ${BRL(t.valor)}</b></td><td><span class="pill ${t.situacao==='pago'?'in':'warn'}">${t.situacao==='pago'?'Pago':'Pendente'}</span></td>
         <td style="position:relative;text-align:right;width:64px"><button class="btn sm" data-fin="menu" data-v="${t.id}" aria-label="Ações" aria-haspopup="menu" style="font-size:18px;font-weight:700;line-height:1;border-color:transparent">⋮</button>${FNX.menu===t.id?`<div class="ng-menu" role="menu"><button data-fin="fatAbrir" data-v="${t.cartao_id}" data-fat="${t.fat}">Ver fatura</button>${t.ids.length?`<button data-fin="fatPagar" data-v="${t.id}">Pagar fatura</button>`:''}</div>`:''}</td></tr>`;
        return `<tr><td>${dataBR(t.data)}</td><td><b data-fin="editar" data-v="${t.id}" style="cursor:pointer">${E(t.descricao)}</b>${parc}${fx}${quemHtml(t)}</td><td>${ct?E(ct.nome):'<span class="muted">—</span>'}</td><td class="num ${rc?'in-t':'out-t'}"><b>${rc?'+':'−'} ${BRL(t.valor)}</b></td><td><span class="pill ${t.situacao==='pago'?'in':'warn'}">${t.situacao==='pago'?(rc?'Recebido':'Pago'):'Pendente'}</span></td>
         <td style="position:relative;text-align:right;width:64px"><button class="btn sm" data-fin="menu" data-v="${t.id}" aria-label="Ações" aria-haspopup="menu" style="font-size:18px;font-weight:700;line-height:1;border-color:transparent">⋮</button>${FNX.menu===t.id?`<div class="ng-menu" role="menu"><button data-fin="editar" data-v="${t.id}">Editar</button><button data-fin="excluir" data-v="${t.id}" style="color:var(--danger,#b3261e)">Excluir</button></div>`:''}</td></tr>`;
      }).join('');
      tabela=`<div class="tw">${L.length?`<table><thead><tr><th>Data</th><th>Descrição</th><th>Categoria</th><th class="num">Valor</th><th>Situação</th><th style="text-align:right">Ações</th></tr></thead><tbody>${linhas}</tbody></table>`:vazio('Nenhum lançamento neste mês.')}</div>${totalLista(L)}`;
    }
    return `${aviso()}${cabecalho(nomeTipo(),{a:'nova',l:'Novo lançamento'},true)}${pronto?cards:''}
     <div class="card">
      <div class="filters" style="margin-bottom:12px;align-items:center"><span class="ag-seg">${seg('','Todos')}${seg('receita','Receitas')}${seg('despesa','Despesas')}</span><div class="fld" style="min-width:200px"><select data-fin-cat aria-label="Categoria">${optCat()}</select></div><div class="fld" style="flex:1;min-width:200px"><input type="search" data-fin-q aria-label="Pesquisar lançamento" placeholder="Pesquisar lançamento" value="${E(FNX.q)}" autocomplete="off"></div></div>
      ${pronto?tabela:carregando()}</div>`;
  }

  /* ---------- Categorias ---------- */
  function vCat(){
    if(!sbc())return `<div class="card">${vazio('O financeiro precisa da conexão com o banco na nuvem. Se você já está conectado, atualize a página (Ctrl + Shift + R) para baixar a versão nova.')}</div>`;
    const pronto=garantir(false);
    let corpo=carregando();
    if(pronto){
      
      const lista=FNX.cats.filter(c=>!FNX.ctipo||c.tipo===FNX.ctipo);
      const linhas=lista.map(c=>`<tr><td><b data-fin="catEditar" data-v="${c.id}" style="cursor:pointer">${E(c.nome)}</b></td><td><span class="pill ${c.tipo==='receita'?'in':'out'}">${c.tipo==='receita'?'Receita':'Despesa'}</span></td><td style="position:relative;text-align:right;width:64px"><button class="btn sm" data-fin="menu" data-v="${c.id}" aria-label="Ações" aria-haspopup="menu" style="font-size:18px;font-weight:700;line-height:1;border-color:transparent">⋮</button>${FNX.menu===c.id?`<div class="ng-menu" role="menu"><button data-fin="catEditar" data-v="${c.id}">Editar</button><button data-fin="catExcluir" data-v="${c.id}" style="color:var(--danger,#b3261e)">Excluir</button></div>`:''}</td></tr>`).join('');
      corpo=`<div class="card"><div class="filters" style="margin-bottom:12px"><div class="fld" style="min-width:200px"><label>Tipo</label><select data-fin-ctipo><option value="receita"${FNX.ctipo==='receita'?' selected':''}>Receitas</option><option value="despesa"${FNX.ctipo==='despesa'?' selected':''}>Despesas</option></select></div></div><div class="tw">${lista.length?`<table><thead><tr><th>Nome</th><th>Tipo</th><th style="text-align:right">Ações</th></tr></thead><tbody>${linhas}</tbody></table>`:FNX.cats.length?vazio('Nenhuma categoria deste tipo.'):`<div style="padding:24px;text-align:center"><p class="muted">Nenhuma categoria ainda.</p><button class="btn pri" data-fin="catPadrao" style="background:${cor()};border-color:${cor()}">Criar categorias padrão</button></div>`}</div></div>`;
    }
    return `${aviso()}${cabecalho('Categorias',{a:'catNova',l:'Cadastrar categoria'},false)}${corpo}`;
  }

  /* ---------- Cartões ---------- */
  const fcDia=(c)=>{const f=+c.dia_fechamento;return f>=1&&f<=31?f:31};
  const fatM=(iso,c)=>{const ym=iso.slice(0,7),[y,m]=ym.split('-').map(Number),f=Math.min(fcDia(c),ultimoDia(y,m));return +iso.slice(8,10)>f?addMes(ym,1):ym};
  const fatFecha=(M,c)=>{const [y,m]=M.split('-').map(Number);return M+'-'+pad(Math.min(fcDia(c),ultimoDia(y,m)))};
  const fatVence=(M,c)=>{const v=+c.dia_vencimento;if(!(v>=1&&v<=31))return '';const f=+c.dia_fechamento>=1?+c.dia_fechamento:31;const ym=v>f?M:addMes(M,1),[y,m]=ym.split('-').map(Number);return ym+'-'+pad(Math.min(v,ultimoDia(y,m)))};
  const fatIntervalo=(M,c)=>{const [y,m]=M.split('-').map(Number),pm=addMes(M,-1),[py,pmm]=pm.split('-').map(Number),f=fcDia(c);const ini=(f+1>ultimoDia(py,pmm))?M+'-01':pm+'-'+pad(f+1);return [ini,fatFecha(M,c)]};
  const dataLonga=iso=>{const p=iso.split('-');return +p[2]+' de '+MESES[+p[1]-1].toLowerCase()+' de '+p[0]};
  const statusFatura=(L,venc)=>{const d=L.filter(t=>t.tipo==='despesa');if(d.length&&d.every(t=>t.situacao==='pago'))return 'Paga';return venc&&hojeISO()>venc?'Vencida':'Aberta'};
  const corStatus=s=>s==='Vencida'?'#d9680b':s==='Paga'?'var(--in)':'var(--navy)';
  async function carregarCart(){
    const sb=sbc();if(!sb)return;const esc=FNX.escopoOk();
    if(FNX.busy.cart)return;FNX.busy.cart=true;
    try{const r=await sb.from('fin_transacoes').select('*').eq('escopo',esc).eq('tipo','despesa').eq('situacao','pendente').order('data',{ascending:true});
      if(r.error)throw r.error;FNX.cpend=(r.data||[]).filter(t=>t.cartao_id);FNX.erro=''}
    catch(e){FNX.erro='Não foi possível carregar os cartões. '+(e.message||'')}
    FNX.ok.cart=esc;FNX.busy.cart=false;render();
  }
  // 6 faturas do gráfico: terminam na última fechada (ou na que está aberta na tela, se for mais nova)
  const fatMeses=(M,c)=>{let fim=addMes(fatM(hojeISO(),c),-1);if(M>fim)fim=M;if(M<addMes(fim,-5))fim=addMes(M,5);return [-5,-4,-3,-2,-1,0].map(i=>addMes(fim,i))};
  async function carregarFat(){
    const sb=sbc(),c=cartao(FNX.cartaoSel);if(!sb||!c)return;const esc=FNX.escopoOk(),k=esc+'|'+c.id+'|'+FNX.fm;
    if(FNX.busy.fat)return;FNX.busy.fat=true;
    const [ini,fim]=fatIntervalo(FNX.fm,c);
    // junto com a fatura, os totais das outras 5 do gráfico (uma consulta por fatura)
    const fm=FNX.fm,outras=fatMeses(fm,c).filter(M=>M!==fm);
    const totais=outras.map(M=>{const [i,f]=fatIntervalo(M,c);return sb.from('fin_transacoes').select('valor').eq('escopo',esc).eq('cartao_id',c.id).eq('tipo','despesa').gte('data',i).lte('data',f)});
    try{const [r,...T]=await Promise.all([sb.from('fin_transacoes').select('*').eq('escopo',esc).eq('cartao_id',c.id).eq('tipo','despesa').gte('data',ini).lte('data',fim).order('data',{ascending:true}),...totais]);
      const ruim=[r,...T].find(x=>x.error);if(ruim)throw ruim.error;FNX.fat=r.data||[];FNX.erro='';
      FNX.fatTot={};T.forEach((x,i)=>{FNX.fatTot[outras[i]]=(x.data||[]).reduce((a,t)=>a+Number(t.valor),0)})}
    catch(e){FNX.erro='Não foi possível carregar a fatura. '+(e.message||'')}
    FNX.ok.fat=k;FNX.busy.fat=false;render();
  }
  function vCart(){
    if(!sbc())return `<div class="card">${vazio('O financeiro precisa da conexão com o banco na nuvem. Se você já está conectado, atualize a página (Ctrl + Shift + R) para baixar a versão nova.')}</div>`;
    const esc=FNX.escopoOk();
    if(FNX.ok.base!==esc&&!FNX.busy.base)carregarBase();
    if(FNX.ok.base===esc&&FNX.cartaoSel&&!cartao(FNX.cartaoSel))FNX.cartaoSel=null;
    if(FNX.cartaoSel)return vFatura();
    if(FNX.ok.cart!==esc&&!FNX.busy.cart&&FNX.ok.base===esc)carregarCart();
    const pronto=FNX.ok.base===esc&&FNX.ok.cart===esc;
    const cab=cabecalho('Cartões de Crédito',{a:'carNovo',l:'Cadastrar cartão'},false);
    if(!pronto)return `${aviso()}${cab}${carregando()}`;
    if(!FNX.cartoes.length)return `${aviso()}${cab}<div class="card">${vazio('Nenhum cartão cadastrado.')}</div>`;
    const quadros=FNX.cartoes.map(c=>{
      const pend=FNX.cpend.filter(t=>t.cartao_id===c.id);
      const usado=pend.reduce((a,t)=>a+Number(t.valor),0);
      const M0=pend.length?pend.map(t=>fatM(t.data,c)).sort()[0]:fatM(hojeISO(),c);
      const doFat=pend.filter(t=>fatM(t.data,c)===M0),total=doFat.reduce((a,t)=>a+Number(t.valor),0);
      const venc=fatVence(M0,c),st=pend.length?(venc&&hojeISO()>venc?'Vencida':'Aberta'):'Aberta';
      const lim=Number(c.limite||0),pc=lim?Math.min(100,usado/lim*100):0;
      const menu=`<button class="btn sm" data-fin="menu" data-v="${c.id}" aria-label="Ações" aria-haspopup="menu" style="font-size:20px;font-weight:700;line-height:1;border-color:transparent">⋮</button>${FNX.menu===c.id?`<div class="ng-menu" role="menu"><button data-fin="carEditar" data-v="${c.id}">Editar</button><button data-fin="carExcluir" data-v="${c.id}" style="color:var(--danger,#b3261e)">Excluir</button></div>`:''}`;
      const linha=(a,b,cl)=>`<div style="display:flex;justify-content:space-between;gap:8px;margin-bottom:9px;font-size:14px"><span class="muted">${a}</span><b${cl?` style="color:${cl}"`:''}>${b}</b></div>`;
      return `<div class="card" data-fin="cartAbrir" data-v="${c.id}" style="cursor:pointer;padding:16px 18px;position:relative">
        <div style="display:flex;align-items:center;gap:10px;margin-bottom:12px"><b style="flex:1;font-size:17px">${E(c.nome)}</b><span style="position:relative">${menu}</span></div>
        <div style="font-weight:800;margin-bottom:10px;color:${corStatus(st)}">Fatura ${st.toLowerCase()}</div>
        ${linha('Valor total',BRL(total),st==='Vencida'?'var(--out)':'')}
        ${venc?linha(st==='Vencida'?'Venceu em':'Vence em',dataLonga(venc)):''}
        ${lim?`<div class="muted" style="display:flex;justify-content:space-between;font-size:12px;margin:8px 0 4px"><span>${BRL(usado)} de ${BRL(lim)}</span><span>${pc.toFixed(2).replace('.',',')}%</span></div><div style="height:10px;border-radius:6px;background:#eef1f8"><div style="height:10px;width:${pc}%;border-radius:6px;background:var(--navy)"></div></div><div class="muted" style="font-size:12px;margin-top:5px">Limite disponível ${BRL(lim-usado)}</div>`:`<div class="muted" style="font-size:12px;margin-top:8px">Limite não informado</div>`}
        <div style="border-top:1px solid var(--line);margin-top:12px;padding-top:10px;text-align:right"><button class="btn sm" data-fin="cartPagar" data-v="${c.id}" style="border-color:transparent;background:none;color:#2f5fc4;font-weight:800;letter-spacing:.04em"${total>0?'':' disabled'}>PAGAR FATURA</button></div></div>`}).join('');
    return `${aviso()}${cab}<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr));gap:16px">${quadros}</div><div class="muted" style="font-size:12px;margin-top:12px">Clique em um cartão para ver os lançamentos dele.</div>`;
  }
  function graficoFatura(c,M,total){
    estiloDash();
    const S=fatMeses(M,c).map(ym=>({ym,v:ym===M?total:Number((FNX.fatTot||{})[ym]||0)})),com=S.filter(x=>x.v>0);
    if(!com.length)return '';
    const HF=170,[passo,teto]=escala(Math.max(...S.map(x=>x.v))*1.1),marcas=[];for(let v=0;v<=teto+0.01;v+=passo)marcas.push(v);
    const grade=marcas.map(v=>`<div class="fd-gl" style="bottom:${v/teto*HF}px"><span>${curto(v)}</span></div>`).join('');
    const mesTx=ym=>nomeMes(ym).split(' ')[0].toLowerCase();
    const dif=i=>{if(i<1||!(S[i].v>0)||!(S[i-1].v>0))return '';const p=Math.round((S[i].v-S[i-1].v)/S[i-1].v*100);return (p===0?'igual a ':(p>0?'+ ':'− ')+Math.abs(p)+'% vs. ')+mesTx(S[i-1].ym)};
    const barras=S.map((x,i)=>{const venc=fatVence(x.ym,c),nome='Fatura de '+nomeMes(x.ym),d=dif(i);
      const dica=x.v?dicaHTML(nome,[['Total',BRL(x.v),'var(--fd-cat)']],null,[d,venc?'vence em '+dataBR(venc):''].filter(Boolean).join(' · ')):dicaHTML(nome,[],null,'Sem lançamentos nesta fatura');
      return `<div class="fd-m${x.ym===M?' sel':''}" tabindex="0" role="button" data-fin="fatAbrir" data-v="${c.id}" data-fat="${x.ym}" data-fin-tip="${E(dica)}" aria-label="${nome}: ${x.v?BRL(x.v):'sem lançamentos'}. Abrir fatura"><div class="fd-bs fd-b1" style="height:${HF}px">${x.v?`<span class="fd-bv"><span>${BRL(x.v)}</span><span>${curto(x.v)}</span></span><i style="height:${Math.max(2,Math.round(x.v/teto*HF))}px"></i>`:'<span class="fd-bn">sem dados</span>'}</div><span class="fd-ml">${MABR[+x.ym.slice(5)-1]}</span></div>`}).join('');
    const media=com.reduce((a,x)=>a+x.v,0)/com.length,dM=dif(S.findIndex(x=>x.ym===M));
    const resumo=[com.length>1?`Média <b>${BRL(media)}</b>`:'',dM?`${nomeMes(M).split(' ')[0]} <b>${dM.split('% vs. ').length>1?dM.replace(/^(.*%)(.*)$/,'$1</b>$2'):dM+'</b>'}`:''].filter(Boolean).join(' · ');
    return `<div class="card" style="margin-bottom:12px"><div style="display:flex;gap:4px 12px;align-items:baseline;flex-wrap:wrap;margin-bottom:12px"><h3 style="margin:0;flex:1 1 auto;font-size:14px">Gastos do cartão mês a mês</h3><span class="fd-rs">${resumo}</span></div><div class="fd-g"><div class="fd-ax" style="height:${HF}px">${grade}</div><div class="fd-ms">${barras}</div></div></div>`;
  }
  function vFatura(){
    const c=cartao(FNX.cartaoSel),esc=FNX.escopoOk(),M=FNX.fm;
    const k=esc+'|'+c.id+'|'+M;
    if(FNX.ok.fat!==k&&!FNX.busy.fat)carregarFat();
    const nav=`<span style="display:inline-flex;align-items:center;gap:4px"><button class="btn sm" data-fin="fmes" data-v="-1" aria-label="Fatura anterior">‹</button><b style="min-width:176px;text-align:center">Fatura de ${nomeMes(M)}</b><button class="btn sm" data-fin="fmes" data-v="1" aria-label="Próxima fatura">›</button></span>`;
    const cab=linhaTopo(`<button class="btn sm" data-fin="cartVoltar">‹ Voltar</button>${tituloTopo(E(c.nome))}${seletorEsc()}<span style="flex:1"></span>${nav}<button class="btn pri" data-fin="cartLanc">Adicionar despesa</button>`);
    if(FNX.ok.fat!==k)return `${aviso()}${cab}${carregando()}`;
    const L=FNX.fat,total=soma(L,t=>t.tipo==='despesa'),venc=fatVence(M,c),st=statusFatura(L,venc);
    const box=(l,v)=>`<div class="card stat" style="padding:12px"><div class="l" style="margin:0;font-size:12px">${l}</div><div style="font-size:22px;font-weight:700;color:var(--ink)">${v}</div></div>`;
    const cards=`<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,160px),1fr));gap:12px;margin:12px 0">${box('Valor da fatura',BRL(total))}${box('Status Fatura',st)}${box('Data de fechamento',dataBR(fatFecha(M,c)))}${box('Data de vencimento',venc?dataBR(venc):'—')}</div>`;
    const linhas=L.map(t=>{
      const ct=cat(t.categoria_id);
      const parc=t.repeticao==='parcelada'&&t.parcela_total?` (${t.parcela_n}/${t.parcela_total})`:'';
      const fx=t.repeticao==='fixa'?' <span class="pill" style="font-size:11px;background:var(--navy-soft);color:var(--navy)">fixa</span>':'';
      return `<tr><td>${dataBR(t.data)}</td><td><b data-fin="editar" data-v="${t.id}" style="cursor:pointer">${E(t.descricao)}${parc}</b>${fx}${quemHtml(t)}</td><td>${ct?E(ct.nome):'<span class="muted">—</span>'}</td><td class="num">${BRL(t.valor)}</td><td>${t.situacao==='pago'?'<span class="pill in">Pago</span>':'<span class="pill" style="background:#fbe9e3;color:#a83a1b">Pendente</span>'}</td>
        <td style="position:relative;text-align:right;width:64px"><button class="btn sm" data-fin="menu" data-v="${t.id}" aria-label="Ações" aria-haspopup="menu" style="font-size:18px;font-weight:700;line-height:1;border-color:transparent">⋮</button>${FNX.menu===t.id?`<div class="ng-menu" role="menu"><button data-fin="editar" data-v="${t.id}">Editar</button><button data-fin="excluir" data-v="${t.id}" style="color:var(--danger,#b3261e)">Excluir</button></div>`:''}</td></tr>`}).join('');
    const pend=L.filter(t=>t.tipo==='despesa'&&t.situacao==='pendente');
    const rodape=`<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;padding:14px 4px 2px"><span class="muted" style="font-size:13px">${L.length} ${L.length===1?'lançamento':'lançamentos'} nesta fatura · Total <b style="color:var(--ink)">${BRL(total)}</b></span>${pend.length?`<button class="btn pri" data-fin="cartPagar" data-v="${c.id}" data-fat="1">Pagar fatura</button>`:''}</div>`;
    return `${aviso()}${cab}${cards}${graficoFatura(c,M,total)}<div class="card"><div class="tw">${L.length?`<table><thead><tr><th>Data</th><th>Descrição</th><th>Categoria</th><th class="num">Valor</th><th>Situação</th><th style="text-align:right">Ações</th></tr></thead><tbody>${linhas}</tbody></table>`:vazio('Nenhum lançamento nesta fatura.')}</div>${rodape}</div>`;
  }
  function pedirPagarFatura(c,doDetalhe){
    let ids,total,M;
    if(doDetalhe){const p=FNX.fat.filter(t=>t.tipo==='despesa'&&t.situacao==='pendente');ids=p.map(t=>t.id);total=p.reduce((a,t)=>a+Number(t.valor),0);M=FNX.fm}
    else{const p=FNX.cpend.filter(t=>t.cartao_id===c.id);if(!p.length)return;M=p.map(t=>fatM(t.data,c)).sort()[0];const d=p.filter(t=>fatM(t.data,c)===M);ids=d.map(t=>t.id);total=d.reduce((a,t)=>a+Number(t.valor),0)}
    if(!ids.length)return;
    FNX.dlg={titulo:'Pagar fatura',msg:`Marcar como paga a fatura de ${nomeMes(M)} do cartão ${c.nome}? São ${ids.length} ${ids.length===1?'lançamento':'lançamentos'}, total de ${BRL(total)}.`,botoes:[{l:'Cancelar',v:'x'},{l:'Pagar fatura',v:'sim',pri:true}],ids,k:'pagar'};
    desenharDrawer();
  }

  /* ---------- Dashboard ---------- */
  const soma=(a,f)=>a.filter(f).reduce((s,t)=>s+Number(t.valor),0);
  const MABR=['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
  const escala=mx=>{if(!(mx>0))return [250,1000];const b=mx/4,p=Math.pow(10,Math.floor(Math.log10(b))),m=[1,2,2.5,5,10].find(k=>k*p>=b)*p;return [m,Math.ceil(mx/m)*m]};
  const curto=v=>v>=1000?(v/1000).toLocaleString('pt-BR',{maximumFractionDigits:1})+' mil':v.toLocaleString('pt-BR',{maximumFractionDigits:1});
  const dicaHTML=(tit,rows,tot,sub,dt,det)=>`<div class="fd-tt">${E(tit)}</div>${rows.map(([l,v,c])=>`<div class="fd-tr"><i style="background:${c}"></i><span>${E(l)}</span><b>${v}</b></div>`).join('')}${tot?`<div class="fd-tr fd-tot"><span>${E(tot[0])}</span><b>${tot[1]}</b></div>`:''}${det&&det.length?`<div class="fd-det">${dt?`<div class="fd-ts">${E(dt)}</div>`:''}${det.map(([n,v])=>`<div class="fd-tr"><span>${E(n)}</span><b>${v}</b></div>`).join('')}</div>`:''}${sub?`<div class="fd-ts">${E(sub)}</div>`:''}`;
  function estiloDash(){
    if(document.getElementById('fin-dash-css'))return;
    const st=document.createElement('style');st.id='fin-dash-css';
    st.textContent=`:root{--fd-cat:#2f5fc4}@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){--fd-cat:#6c8be0}}:root[data-theme="dark"]{--fd-cat:#6c8be0}
.fd-leg{display:flex;gap:16px;font-size:12px;color:var(--muted);margin-bottom:14px}.fd-leg i{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:6px}
.fd-g{position:relative;padding-left:52px}.fd-ax{position:absolute;left:0;right:0;top:6px;pointer-events:none}
.fd-gl{position:absolute;left:52px;right:0;border-top:1px solid var(--line)}.fd-gl span{position:absolute;right:100%;top:-8px;margin-right:8px;font-size:11px;line-height:16px;color:var(--muted);white-space:nowrap}
.fd-ms{position:relative;display:flex}.fd-m{flex:1;min-width:0;display:flex;flex-direction:column;align-items:center;padding:6px 0 4px;border-radius:8px;outline:0;cursor:pointer}
.fd-bs{display:flex;align-items:flex-end;justify-content:center;gap:2px;width:100%}.fd-bs i{display:block;width:min(22px,34%);border-radius:4px 4px 0 0;transition:opacity .15s}
.fd-b1{flex-direction:column;align-items:center;justify-content:flex-end;gap:4px}.fd-b1 i{width:min(44px,60%);background:var(--fd-cat);opacity:.55}.fd-m.sel .fd-b1 i{opacity:1}
.fd-bv{font-size:12px;font-weight:700;white-space:nowrap;background:var(--surface);padding:0 3px;border-radius:3px}.fd-bv span+span{display:none}.fd-bn{font-size:11px;color:var(--muted)}.fd-rs{font-size:13px;color:var(--muted)}.fd-rs b{color:var(--ink)}
@media (max-width:760px){.fd-bv{font-size:11px}.fd-bv span{display:none}.fd-bv span+span{display:inline}}
.fd-ml{font-size:12px;color:var(--muted);margin-top:7px}.fd-m.sel .fd-ml{color:var(--ink);font-weight:700}
.fd-m:hover,.fd-m:focus-visible{background:color-mix(in srgb,var(--navy-soft) 65%,transparent)}.fd-ms:hover .fd-m:not(:hover) .fd-bs i{opacity:.4}
.fd-cs{margin:0 -8px}.fd-c{display:grid;grid-template-columns:minmax(0,1fr) auto 40px;gap:4px 8px;align-items:baseline;padding:6px 8px;border-radius:8px;font-size:13px;outline:0;cursor:pointer}
.fd-cn{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.fd-c b{font-variant-numeric:tabular-nums}.fd-cp{text-align:right;color:var(--muted);font-size:12px}
.fd-ct{grid-column:1/-1;height:8px}.fd-ct i{display:block;height:8px;background:var(--fd-cat);border-radius:0 4px 4px 0;transition:opacity .15s}
.fd-c:hover,.fd-c:focus-visible{background:var(--navy-soft)}.fd-cs:hover .fd-c:not(:hover) .fd-ct i{opacity:.4}
#fin-tip{position:fixed;z-index:80;pointer-events:none;min-width:190px;max-width:290px;background:var(--surface);color:var(--ink);border:1px solid var(--line);border-radius:10px;box-shadow:0 8px 24px rgba(0,0,0,.2);padding:10px 12px;font-size:13px}#fin-tip[hidden]{display:none}
.fd-tt{font-weight:700;margin-bottom:6px}.fd-tr{display:flex;align-items:center;gap:8px;line-height:1.7}.fd-tr i{width:12px;height:3px;border-radius:2px;flex:none}.fd-tr span{flex:1;color:var(--muted)}.fd-tr b{white-space:nowrap;font-variant-numeric:tabular-nums}
.fd-tot,.fd-det{border-top:1px solid var(--line);margin-top:5px;padding-top:5px}.fd-det b{font-weight:500}.fd-ts{font-size:12px;color:var(--muted);margin-top:3px}
.fd-ver{border:0;background:none;color:var(--fd-cat);font:inherit;font-size:13px;font-weight:700;cursor:pointer;padding:4px 8px;margin:-4px -8px -4px 0;border-radius:6px;white-space:nowrap}.fd-ver:hover{background:var(--navy-soft)}
.modal.fd-f{max-width:860px;padding:0;display:flex;flex-direction:column;max-height:calc(100vh - 32px);overflow:hidden;margin:0 auto}
.fd-fh{display:flex;flex-wrap:wrap;align-items:center;gap:12px;padding:16px 22px;border-bottom:1px solid var(--line)}.fd-fh h3{margin:0;font-size:18px;flex:1;min-width:0}.fd-x{border:0;background:none;color:var(--ink);font-size:20px;line-height:1;cursor:pointer;width:36px;height:36px;border-radius:50%;flex:none}.fd-x:hover{background:var(--navy-soft)}
.fd-fb{overflow:auto;padding:8px 14px 14px}.fd-ff{display:flex;justify-content:space-between;gap:12px;padding:14px 22px;border-top:1px solid var(--line);font-weight:700}
.fd-r,.fd-li{display:grid;width:100%;border:0;border-bottom:1px solid var(--line);background:none;color:var(--ink);font:inherit;text-align:left;cursor:pointer;align-items:baseline}
.fd-r{grid-template-columns:minmax(0,1fr) auto 44px 12px;gap:5px 10px;padding:11px 8px;font-size:14px}.fd-r small,.fd-sh small{color:var(--muted);font-size:12px;font-weight:400;margin-left:8px}.fd-r .fd-ct{grid-column:1/4}.fd-r b,.fd-li b,.fd-sh b{font-variant-numeric:tabular-nums;white-space:nowrap}
.fd-r:hover,.fd-li:hover{background:var(--navy-soft)}.fd-sx{color:var(--muted);font-weight:700}
.fd-fat{display:flex;gap:10px;align-items:center;padding:9px 0;border-top:1px solid var(--line);font-size:13px;cursor:pointer}
.fd-sh{display:flex;align-items:center;gap:10px;padding:16px 30px 8px 8px;font-size:14px;font-weight:700;border-bottom:2px solid var(--line)}.fd-sh>span{flex:1;min-width:0}.fd-sh .fd-ver{margin:0}
.fd-li{grid-template-columns:48px minmax(0,1fr) auto 12px;gap:10px;padding:10px 8px;font-size:14px}.fd-li b{font-weight:600}.fd-ld{font-weight:700}.fd-li:hover .fd-ld{text-decoration:underline}.fd-ld small{display:inline-block;color:var(--muted);font-size:12px;font-weight:400;margin-left:8px}`;
    document.head.appendChild(st);
  }
  /* balão com os valores: mouse, toque e teclado */
  function mostraDica(el,x,y){
    let d=document.getElementById('fin-tip');if(!d){d=document.createElement('div');d.id='fin-tip';d.setAttribute('role','tooltip');document.body.appendChild(d)}
    if(d._el!==el||d.hidden){d.innerHTML=el.getAttribute('data-fin-tip');d._el=el;d.hidden=false}
    const r=d.getBoundingClientRect();let l=x+14,t=y-r.height-12;
    if(l+r.width>innerWidth-8)l=Math.max(8,x-r.width-14);if(t<8)t=Math.min(innerHeight-r.height-8,y+16);
    d.style.left=l+'px';d.style.top=Math.max(8,t)+'px';
  }
  const escondeDica=()=>{const d=document.getElementById('fin-tip');if(d)d.hidden=true};
  const alvoDica=e=>e.target&&e.target.closest?e.target.closest('[data-fin-tip]'):null;
  ['pointermove','pointerdown'].forEach(n=>document.addEventListener(n,e=>{const el=alvoDica(e);if(el)mostraDica(el,e.clientX,e.clientY);else escondeDica()}));
  document.addEventListener('focusin',e=>{const el=alvoDica(e);if(el&&el.matches(':focus-visible')){const r=el.getBoundingClientRect();mostraDica(el,r.left+r.width/2,r.top+20)}});
  document.addEventListener('focusout',e=>{if(alvoDica(e))escondeDica()});
  document.addEventListener('keydown',e=>{if(e.key==='Escape')escondeDica()});
  document.documentElement.addEventListener('pointerleave',e=>{if(e.pointerType==='mouse')escondeDica()});
  window.addEventListener('scroll',escondeDica,true);
  /* janela do gráfico: lista de categorias (ou meios) > despesas de uma delas, separadas por onde estão */
  const fechaTudo=()=>{const r=document.getElementById('fin-full');if(r)r.remove();FNX.jan=null};
  const nomeMeio=t=>{const c=t.cartao_id&&cartao(t.cartao_id);return t.cartao_id?'Cartão'+(c?' '+c.nome:''):(t.pago_com||'Não informado')};
  const nomeCat=t=>(cat(t.categoria_id)||{nome:'Sem categoria'}).nome;
  function abreTudo(k,g,manter){
    const F=FNX.full,doMes=k==='mes';if(!F||(!doMes&&(!F[k]||!F[k].length))){fechaTudo();return}
    const X=g&&!doMes?F[k].find(x=>x.n===g):null;if(!doMes)g=X?X.n:'';
    escondeDica();estiloDash();FNX.jan={k,g};
    let r=document.getElementById('fin-full');const rol=manter&&r?r.querySelector('.fd-fb').scrollTop:0;
    if(!r){r=document.createElement('div');r.id='fin-full';r.className='ov';r.style.zIndex='45';document.body.appendChild(r);
      r.addEventListener('click',e=>{if(e.target===r||e.target.closest('[data-x]'))fechaTudo()})}
    const p=v=>{const x=v/F.total*100;return x>0&&x<1?'&lt;1%':Math.round(x)+'%'},ql=q=>q+(q===1?' lançamento':' lançamentos');
    const todas=k==='cat'?'Todas as categorias':'Todos os meios';
    const linha=t=>`<button type="button" class="fd-li" ${t.agrupado?`data-fin="fatAbrir" data-v="${t.cartao_id}" data-fat="${t.fat}"`:`data-fin="editar" data-v="${t.id}"`} aria-label="${t.agrupado?'Ver fatura':'Editar'} ${E(t.descricao)}, ${BRL(t.valor)}"><span class="muted">${t.data.slice(8,10)}/${t.data.slice(5,7)}</span><span class="fd-ld">${E(t.descricao)}${t.parcela_total?` (${t.parcela_n}/${t.parcela_total})`:''}${doMes?`<small>${t.agrupado?'fatura':E(nomeCat(t))}</small>`:''}${quemHtml(t)}</span><b>${BRL(t.valor)}</b><span class="fd-sx" aria-hidden="true">›</span></button>`;
    const porData=(a,b)=>a.data<b.data?1:a.data>b.data?-1:b.valor-a.valor;
    let titulo,corpo,pe,filtro='';
    if(doMes){
      const [ym,tp]=g.split('|'),T=efetivas(FNX.hist,ym),R=T.filter(t=>t.tipo==='receita').sort(porData),D=T.filter(t=>t.tipo==='despesa').sort(porData),sR=soma(R,()=>true),sD=soma(D,()=>true);
      titulo=(tp==='receita'?'Receitas':tp==='despesa'?'Despesas':'Receitas e despesas')+' · '+nomeMes(ym);
      const sec=(n,L,v,cl)=>`<section><div class="fd-sh"><span>${n}<small>${ql(L.length)}</small></span><b style="color:${cl}">${BRL(v)}</b></div>${L.length?L.map(linha).join(''):'<div class="muted" style="padding:12px 8px">Nenhum lançamento.</div>'}</section>`;
      corpo=(tp==='despesa'?'':sec('Receitas',R,sR,'var(--in)'))+(tp==='receita'?'':sec('Despesas',D,sD,'var(--out)'));
      filtro=`<span class="ag-seg">${[['','Tudo'],['receita','Receitas'],['despesa','Despesas']].map(([v,l])=>`<button type="button" class="btn sm${tp===v?' pri':''}" aria-pressed="${tp===v}" data-fin="ver" data-v="mes" data-g="${ym}|${v}">${l}</button>`).join('')}</span>`;
      const s0=sR-sD;pe=tp==='receita'?`<span>Total de receitas</span><span>${BRL(sR)}</span>`:tp==='despesa'?`<span>Total de despesas</span><span>${BRL(sD)}</span>`:`<span>Saldo do mês</span><span>${s0<0?'− ':''}${BRL(Math.abs(s0))}</span>`;
    }else if(!X){
      titulo=(k==='cat'?'Despesas por categoria':'Despesas por meio de pagamento')+' · '+nomeMes(F.mes);
      corpo=F[k].map(x=>`<button type="button" class="fd-r" data-fin="ver" data-v="${k}" data-g="${E(x.n)}"><span>${E(x.n)}<small>${ql(x.q)}</small></span><b>${BRL(x.v)}</b><span class="fd-cp">${p(x.v)}</span><span class="fd-sx" aria-hidden="true">›</span><div class="fd-ct"><i style="width:${Math.max(1,x.v/F[k][0].v*100)}%"></i></div></button>`).join('');
      pe=`<span>Total de despesas</span><span>${BRL(F.total)}</span>`;
    }else{
      titulo=E(X.n)+' · '+nomeMes(F.mes);
      const G={};X.L.forEach(t=>{const n=k==='cat'?nomeMeio(t):nomeCat(t),o=G[n]=G[n]||{n,v:0,L:[]};o.v+=Number(t.valor);o.L.push(t)});
      corpo=Object.values(G).sort((a,b)=>b.v-a.v).map(o=>{
        const t0=o.L[0],c=t0.cartao_id&&cartao(t0.cartao_id),M=c&&fatM(t0.data,c),venc=c&&fatVence(M,c);
        const ir=k==='cat'&&c?`<button type="button" class="fd-ver" data-fin="fatAbrir" data-v="${c.id}" data-fat="${M}">Ver fatura</button>`:'';
        return `<section><div class="fd-sh"><span>${E(o.n)}${k==='cat'&&venc?`<small>fatura que vence em ${venc.slice(8,10)}/${venc.slice(5,7)}</small>`:''}</span>${ir}<b>${BRL(o.v)}</b></div>${[...o.L].sort(porData).map(linha).join('')}</section>`}).join('');
      pe=`<span>${ql(X.q)} · ${p(X.v)} das despesas</span><span>${BRL(X.v)}</span>`;
    }
    r.innerHTML=`<div class="modal fd-f" role="dialog" aria-modal="true" aria-label="${titulo}"><div class="fd-fh">${X?`<button type="button" class="btn sm" data-fin="ver" data-v="${k}" data-g="">‹ ${todas}</button>`:''}<h3>${titulo}</h3>${filtro}<button type="button" class="fd-x" data-x aria-label="Fechar">✕</button></div><div class="fd-fb">${corpo}</div><div class="fd-ff">${pe}</div></div>`;
    r.querySelector('.fd-fb').scrollTop=rol;if(!manter)r.querySelector('[data-x]').focus({preventScroll:true});
  }
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!FNX.drw&&!FNX.dlg)fechaTudo();if((e.key==='Enter'||e.key===' ')&&e.target.matches&&e.target.matches('.fd-c,.fd-m,.fd-fat')){e.preventDefault();e.target.click()}});
  function vDash(){
    estiloDash();
    if(!sbc())return `<div class="card">${vazio('O financeiro precisa da conexão com o banco na nuvem. Se você já está conectado, atualize a página (Ctrl + Shift + R) para baixar a versão nova.')}</div>`;
    const pronto=garantirDash();
    const emp=FNX.escopoOk()==='empresa';
    const cab=cabecalho('Dashboard',null,true);
    if(!pronto)return `${aviso()}${cab}${carregando()}`;
    const mes=FNX.mes,ant=addMes(mes,-1),H=FNX.hist;
    const doMes=efetivas(H,mes),doAnt=efetivas(H,ant);
    const rec=soma(doMes,t=>t.tipo==='receita'),des=soma(doMes,t=>t.tipo==='despesa'),pag=soma(doMes,t=>t.tipo==='despesa'&&t.situacao==='pendente');
    const nPend=doMes.filter(t=>t.tipo==='despesa'&&t.situacao==='pendente').length;
    const recA=soma(doAnt,t=>t.tipo==='receita'),desA=soma(doAnt,t=>t.tipo==='despesa');
    const comp=(atual,antes,bom)=>{if(!antes&&!atual)return 'sem movimento';if(!antes)return 'sem dados em '+MABR[+ant.slice(5)-1].toLowerCase();const p=Math.round((atual-antes)/antes*100);return p===0?'igual ao mês anterior':(p>0?'+ ':'− ')+Math.abs(p)+'% vs. mês anterior'};
    const dif=(rec-des)-(recA-desA);
    const stat=(l,v,cl,sub)=>`<div class="card stat" style="padding:12px"><div class="l" style="margin:0;font-size:12px">${l}</div><div style="font-size:22px;font-weight:700;color:${cl}">${BRL(v)}</div><div class="muted" style="font-size:12px;margin-top:2px">${sub}</div></div>`;
    const cards=`<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,160px),1fr));gap:12px;margin-bottom:12px">${stat('Saldo',rec-des,'var(--ink)',(doAnt.length?((dif>=0?'+ ':'− ')+BRL(Math.abs(dif))+' vs. mês anterior'):'sem dados no mês anterior'))}${stat('Receitas',rec,'var(--fin-in)',comp(rec,recA))}${stat('Despesas',des,'var(--fin-out)',comp(des,desA))}${stat('A pagar',pag,'var(--fin-out)',nPend+(nPend===1?' lançamento pendente':' lançamentos pendentes'))}</div>`;
    // gráfico 6 meses
    const meses=[0,1,2,3,4,5].map(i=>addMes(mes,i-5));
    const serie=meses.map(ym=>{const L=efetivas(H,ym);return {ym,r:soma(L,t=>t.tipo==='receita'),d:soma(L,t=>t.tipo==='despesa')}});
    const [passo,teto]=escala(Math.max(...serie.map(x=>Math.max(x.r,x.d))));
    const H6=272,marcas=[];for(let v=0;v<=teto+0.01;v+=passo)marcas.push(v);
    const grade=marcas.map(v=>`<div class="fd-gl" style="bottom:${v/teto*H6}px"><span>${curto(v)}</span></div>`).join('');
    const barras=serie.map(x=>{const s0=x.r-x.d,nome=nomeMes(x.ym),h=v=>v>0?Math.max(2,Math.round(v/teto*H6)):0;
      const dica=dicaHTML(nome,[['Receitas',BRL(x.r),'var(--fin-in)'],['Despesas',BRL(x.d),'var(--fin-out)']],['Saldo',(s0<0?'− ':'')+BRL(Math.abs(s0))],x.r||x.d?'':'Sem lançamentos neste mês');
      return `<div class="fd-m${x.ym===mes?' sel':''}" tabindex="0" role="button" data-fin="ver" data-v="mes" data-g="${x.ym}|" data-fin-tip="${E(dica)}" aria-label="${nome}: receitas ${BRL(x.r)}, despesas ${BRL(x.d)}, saldo ${s0<0?'menos ':''}${BRL(Math.abs(s0))}. Ver lançamentos"><div class="fd-bs" style="height:${H6}px"><i data-fin="ver" data-v="mes" data-g="${x.ym}|receita" style="height:${h(x.r)}px;background:var(--fin-in)"></i><i data-fin="ver" data-v="mes" data-g="${x.ym}|despesa" style="height:${h(x.d)}px;background:var(--fin-out)"></i></div><span class="fd-ml">${MABR[+x.ym.slice(5)-1]}</span></div>`}).join('');
    const grafico=`<div class="fd-leg"><span><i style="background:var(--fin-in)"></i>Receitas</span><span><i style="background:var(--fin-out)"></i>Despesas</span></div><div class="fd-g"><div class="fd-ax" style="height:${H6}px">${grade}</div><div class="fd-ms">${barras}</div></div>`;
    // despesas por categoria
    // compras do cartão entram na categoria de cada compra (no mês em que a fatura vence)
    const abre=L=>L.flatMap(t=>{if(!t.agrupado)return [t];const c=cartao(t.cartao_id);return H.filter(x=>x.cartao_id===t.cartao_id&&x.tipo==='despesa'&&c&&fatM(x.data,c)===t.fat)});
    const agrupa=L=>{const o={};abre(L).filter(t=>t.tipo==='despesa').forEach(t=>{const n=(cat(t.categoria_id)||{nome:'Sem categoria'}).nome,x=o[n]=o[n]||{n,v:0,q:0,k:0,L:[]};x.L.push(t);x.v+=Number(t.valor);x.q++;if(t.cartao_id)x.k+=Number(t.valor)});return o};
    const porCat=agrupa(doMes),porAnt=agrupa(doAnt);
    let lista=Object.values(porCat).sort((a,b)=>b.v-a.v);const todasCat=lista;
    if(lista.length>8){const r=lista.slice(7);lista=[...lista.slice(0,7),{n:'Outras categorias',v:r.reduce((s,x)=>s+x.v,0),q:r.reduce((s,x)=>s+x.q,0),k:0,itens:r}]}
    const pct=v=>{const p=v/des*100;return (p>0&&p<1?'<1':Math.round(p))+'%'};
    const maior=lista.length?lista[0].v:1;
    const linhasCat=lista.length?`<div class="fd-cs">${lista.map(x=>{
      let det=x.itens?x.itens.map(i=>[i.n,i.v]):x.k>0?[['No cartão',x.k],...(x.v-x.k>0.004?[['Fora do cartão',x.v-x.k]]:[])]:[];
      if(det.length>6){const r=det.slice(5);det=[...det.slice(0,5),['Outras',r.reduce((s,i)=>s+i[1],0)]]}
      const av=porAnt[x.n]?porAnt[x.n].v:0;
      const sub=x.itens?'':x.q+(x.q===1?' lançamento':' lançamentos')+(av?' · mês anterior '+BRL(av):'');
      const dica=dicaHTML(x.n,[[pct(x.v)+' das despesas',BRL(x.v),'var(--fd-cat)']],null,sub,'',det.map(([n,v])=>[n,BRL(v)]));
      return `<div class="fd-c" tabindex="0" role="button" data-fin="ver" data-v="cat" data-g="${E(x.itens?'':x.n)}" data-fin-tip="${E(dica)}" aria-label="${E(x.n)}: ${BRL(x.v)}, ${E(pct(x.v))} das despesas. Ver lançamentos"><span class="fd-cn">${E(x.n)}</span><b>${BRL(x.v)}</b><span class="fd-cp">${E(pct(x.v))}</span><div class="fd-ct"><i style="width:${Math.max(1,x.v/maior*100)}%"></i></div></div>`}).join('')}</div>`:vazio('Nenhuma despesa neste mês.');
    // despesas por meio de pagamento
    const meios={};abre(doMes).filter(t=>t.tipo==='despesa').forEach(t=>{const cr=t.cartao_id&&cartao(t.cartao_id),n=t.cartao_id?'Cartão'+(cr?' '+cr.nome:''):(t.pago_com||'Não informado'),x=meios[n]=meios[n]||{n,v:0,q:0,c:{},L:[]};x.L.push(t);x.v+=Number(t.valor);x.q++;const k=(cat(t.categoria_id)||{nome:'Sem categoria'}).nome;x.c[k]=(x.c[k]||0)+Number(t.valor)});
    const listaM=Object.values(meios).sort((a,b)=>b.v-a.v);
    const linhasM=listaM.length?`<div class="fd-cs">${listaM.map(x=>{const ct0=x.L[0].cartao_id&&cartao(x.L[0].cartao_id);
      let det=Object.entries(x.c).sort((a,b)=>b[1]-a[1]);if(det.length>5)det=[...det.slice(0,4),['Outras categorias',det.slice(4).reduce((s,i)=>s+i[1],0)]];
      const dica=dicaHTML(x.n,[[pct(x.v)+' das despesas',BRL(x.v),'var(--fd-cat)']],null,x.q+(x.q===1?' lançamento':' lançamentos'),'Principais categorias',det.map(([n,v])=>[n,BRL(v)]));
      return `<div class="fd-c" tabindex="0" role="button" ${ct0?`data-fin="fatAbrir" data-v="${ct0.id}" data-fat="${fatM(x.L[0].data,ct0)}"`:`data-fin="ver" data-v="meio" data-g="${E(x.n)}"`} data-fin-tip="${E(dica)}" aria-label="${E(x.n)}: ${BRL(x.v)}, ${E(pct(x.v))} das despesas. Ver lançamentos"><span class="fd-cn">${E(x.n)}</span><b>${BRL(x.v)}</b><span class="fd-cp">${E(pct(x.v))}</span><div class="fd-ct"><i style="width:${Math.max(1,x.v/listaM[0].v*100)}%"></i></div></div>`}).join('')}</div>`:vazio('Nenhuma despesa neste mês.');
    FNX.full={mes,total:des,cat:todasCat,meio:listaM};
    if(FNX.jan)setTimeout(()=>{if(FNX.jan)abreTudo(FNX.jan.k,FNX.jan.g,true)},0);
    // vencimentos
    const venc=doMes.filter(t=>t.situacao==='pendente').sort((a,b)=>a.data<b.data?-1:a.data>b.data?1:0).slice(0,6);
    const linhasV=venc.length?venc.map(t=>`<div style="display:flex;gap:10px;padding:9px 0;border-top:1px solid var(--line);font-size:13px"><span class="muted" style="width:42px">${t.data.slice(8,10)}/${t.data.slice(5,7)}</span><span style="flex:1;font-weight:600">${E(t.descricao)}</span><span class="${t.tipo==='receita'?'in-t':''}">${t.tipo==='receita'?'a receber ':''}${BRL(t.valor)}</span></div>`).join(''):vazio('Nada pendente neste mês.');
    // faturas
    const fat=doMes.filter(t=>t.agrupado);
    const linhasF=fat.length?fat.map(t=>`<div class="fd-fat" role="button" tabindex="0" data-fin="fatAbrir" data-v="${t.cartao_id}" data-fat="${t.fat}" aria-label="Ver as despesas do ${E(t.descricao)}, ${BRL(t.valor)}"><span style="flex:1;font-weight:600">${E(t.descricao)}</span><span class="muted">vence ${t.data.slice(8,10)}/${t.data.slice(5,7)}</span><b class="out-t">${BRL(t.valor)}</b></div>`).join(''):vazio('Nenhuma fatura de cartão neste mês.');
    const bloco=(t,h,ver)=>`<div class="card"><div style="display:flex;align-items:center;gap:8px;margin:0 0 12px;min-height:20px"><h3 style="margin:0;font-size:14px;flex:1">${t}</h3>${ver?`<button type="button" class="fd-ver" data-fin="ver" data-v="${ver}" data-g="">Ver tudo</button>`:''}</div>${h}</div>`;
    return `${aviso()}${cab}${cards}
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:14px;margin-bottom:14px">${bloco('Receitas x Despesas · últimos 6 meses',grafico)}${bloco('Despesas por categoria',linhasCat,lista.length?'cat':'')}</div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:14px">${bloco('Despesas por meio de pagamento',linhasM,listaM.length?'meio':'')}${bloco('Próximos vencimentos',linhasV)}${bloco('Faturas dos cartões',linhasF)}</div>`;
  }

  /* cores do Financeiro: verde e vermelho vivos (textos pequenos um pouco mais escuros, para dar leitura) */
  function estiloCores(){
    if(document.getElementById('fin-cores'))return;
    const st=document.createElement('style');st.id='fin-cores';
    st.textContent=`:root{--fin-in:#4caf50;--fin-out:#f44336}
@media (prefers-color-scheme:light){:root:not([data-theme="dark"]) :is(.content:has(.fin-topo),#fin-full){--in:#27823a;--in-bg:#e6f5e7;--out:#d32f2f;--out-bg:#fdeae8}}
:root[data-theme="light"] :is(.content:has(.fin-topo),#fin-full){--in:#27823a;--in-bg:#e6f5e7;--out:#d32f2f;--out-bg:#fdeae8}`;
    document.head.appendChild(st);
  }
  FNX.view=k=>{try{estiloCores();return k==='dash'?vDash():k==='cat'?vCat():k==='cart'?vCart():vTrans()}catch(e){return `<div class="card"><div class="err">Erro na tela do financeiro: ${E(e.message)}</div></div>`}};

  /* ---------- painel lateral ---------- */
  const campo=(l,h)=>`<div class="fld"><label>${l}</label>${h}</div>`;
  const opcoes=(arr,sel,vazioTxt)=>(vazioTxt!==undefined?`<option value="">${E(vazioTxt)}</option>`:'')+arr.map(([v,l])=>`<option value="${E(v)}"${String(v)===String(sel)?' selected':''}>${E(l)}</option>`).join('');
  const raiz=()=>{let r=document.getElementById('fin-root');if(!r){r=document.createElement('div');r.id='fin-root';document.body.appendChild(r)}return r};
  const fechar=()=>{FNX.drw=null;FNX.dlg=null;raiz().innerHTML=''};
  function pagoComOpts(sel,tipo){
    const base=[['Conta corrente','Conta corrente'],['Carteira','Carteira'],['Pix','Pix']];
    const crt=(tipo==='receita'?[]:FNX.cartoes).map(c=>['cartao:'+c.id,'Cartão '+c.nome]);
    return opcoes([...base,...crt],sel);
  }
  function lerForm(){
    const f=document.getElementById('fin-form');if(!f||!FNX.drw)return;const d=FNX.drw.d;
    const g=n=>f.elements[n];
    ['favorecido','descricao','valor','data','categoria_id','pago_com','situacao','dia','ate','parcelas','primeira','nome','limite','fecha','vence'].forEach(n=>{if(g(n))d[n]=g(n).value});
  }
  function desenharDrawer(){
    const D=FNX.drw;if(!D){raiz().innerHTML=FNX.dlg?dialogHtml():'';return}
    const d=D.d,c=cor();
    let titulo='',corpo='';
    if(D.k==='trans'){
      titulo=D.id?(d.soCartao?'Editar despesa':'Editar lançamento'):(d.soCartao?'Nova despesa':'Novo lançamento');
      const seg=(n,v,l)=>`<button type="button" class="btn sm${d[n]===v?' pri':''}" data-fin="${n==='tipo'?'fTipo':n==='situacao'?'fSit':'fRep'}" data-v="${v}" style="flex:1${d[n]===v?`;background:${c};border-color:${c}`:''}">${l}</button>`;
      const cats=FNX.cats.filter(x=>x.tipo===d.tipo).map(x=>[x.id,x.nome]);
      const rep=d.repeticao,valL=rep==='fixa'?'Valor mensal':rep==='parcelada'?'Valor total':'Valor';
      const dias=Array.from({length:31},(_,i)=>[String(i+1),String(i+1)]);
      const extraF=rep==='fixa'?`<div class="locbox" style="margin:0">${campo('Repete todo dia',`<select name="dia">${opcoes(dias,d.dia)}</select>`)}<div style="height:8px"></div>${campo('Até quando',`<select name="ate">${opcoes([['24','Sem fim (gera 24 meses)'],['6','6 meses'],['12','12 meses'],['36','36 meses']],d.ate)}</select>`)}</div>`:'';
      const extraP=rep==='parcelada'?`<div class="locbox" style="margin:0">${campo('Nº de parcelas',`<input name="parcelas" type="text" inputmode="numeric" maxlength="3" placeholder="Digite o número, ex.: 10" value="${E(d.parcelas)}" autocomplete="off">`)}</div>`:'';
      corpo=`${d.soCartao?'':`<div style="display:flex;gap:6px">${seg('tipo','despesa','Despesa')}${seg('tipo','receita','Receita')}</div>`}
        ${campo(d.tipo==='receita'?'Recebido de (quem pagou)':'Pago para (quem recebeu)',`<input name="favorecido" value="${E(d.favorecido)}" placeholder="Nome da pessoa ou da loja" autocomplete="off" list="fin-nomes"><datalist id="fin-nomes">${nomesHtml()}</datalist><div id="fin-sug" aria-live="polite">${sugHtml(d)}</div>`)}
        ${campo('Descrição (o que foi)',`<input name="descricao" value="${E(d.descricao)}" placeholder="Ex.: Compra do mês" autocomplete="off">`)}
        ${campo(valL,`<input name="valor" inputmode="decimal" value="${E(d.valor)}" placeholder="0,00" autocomplete="off">`)}
        ${campo('Data',`<input type="date" name="data" value="${E(d.data)}">`)}
        ${campo('Categoria',`<select name="categoria_id">${opcoes(cats,d.categoria_id,cats.length?'Sem categoria':'Sem categoria (cadastre em Categorias)')}</select>`)}
        ${d.soCartao?'':campo('Pago com',`<select name="pago_com">${pagoComOpts(d.pago_com,d.tipo)}</select>`)}
        ${D.id?(d.grupoInfo?`<div class="muted" style="font-size:13px">${E(d.grupoInfo)}</div>`:''):`${campo('Repetição',`<div style="display:flex;gap:6px">${seg('repeticao','unica','Única')}${seg('repeticao','fixa','Fixa (mensal)')}${seg('repeticao','parcelada','Parcelado')}</div>`)}${extraF}${extraP}`}
        ${d.soCartao?'':campo('Situação',`<div style="display:flex;gap:6px">${seg('situacao','pago','Pago')}${seg('situacao','pendente','Pendente')}</div>`)}`;
    }else if(D.k==='cat'){
      titulo=D.id?'Editar categoria':'Nova categoria';
      corpo=`${campo('Nome',`<input name="nome" value="${E(d.nome)}" autocomplete="off">`)}${campo('Tipo',`<div style="display:flex;gap:6px">${['despesa','receita'].map(v=>`<button type="button" class="btn sm${d.tipo===v?' pri':''}" data-fin="cTipo" data-v="${v}" style="flex:1${d.tipo===v?`;background:${c};border-color:${c}`:''}">${v==='despesa'?'Despesa':'Receita'}</button>`).join('')}</div>`)}`;
    }else{
      titulo=D.id?'Editar cartão':'Novo cartão';
      const dias=Array.from({length:31},(_,i)=>[String(i+1),'Dia '+(i+1)]);
      corpo=`${campo('Nome do cartão',`<input name="nome" value="${E(d.nome)}" placeholder="Ex.: Nubank" autocomplete="off">`)}${campo('Limite',`<input name="limite" inputmode="decimal" value="${E(d.limite)}" placeholder="0,00" autocomplete="off">`)}${campo('Fecha no dia',`<select name="fecha">${opcoes(dias,d.fecha,'Não informar')}</select>`)}${campo('Vence no dia',`<select name="vence">${opcoes(dias,d.vence,'Não informar')}</select>`)}`;
    }
    raiz().innerHTML=`<div class="ov drw" data-fin="fundo"><div class="modal drw" role="dialog" aria-modal="true" aria-label="${E(titulo)}"><form class="drf" id="fin-form" novalidate><div class="drh" style="background:${c}"><h3>${E(titulo)}</h3><button type="button" class="drx" data-fin="fechar" aria-label="Fechar">✕</button></div><div class="drb"><div class="form" style="display:flex;flex-direction:column;align-items:stretch;gap:12px">${D.err?`<div class="err" role="alert">${E(D.err)}</div>`:''}${corpo}</div></div><div class="mf"><button type="button" class="btn" data-fin="fechar">Cancelar</button><button type="submit" class="btn pri" style="background:${c};border-color:${c}"${D.salvando?' disabled':''}>${D.salvando?'Salvando…':'Salvar'}</button></div></form></div></div>${FNX.dlg?dialogHtml():''}`;
  }
  function dialogHtml(){
    const g=FNX.dlg;if(!g)return '';
    return `<div class="ov" style="z-index:60"><div class="modal" role="dialog" aria-modal="true"><h3>${E(g.titulo)}</h3><p style="margin:0">${E(g.msg)}</p><div class="mf" style="flex-wrap:wrap">${g.botoes.map(b=>`<button class="btn${b.pri?' pri':''}" data-fin="dlg" data-v="${b.v}"${b.perigo?' style="background:var(--danger,#b3261e);border-color:var(--danger,#b3261e);color:#fff"':''}>${E(b.l)}</button>`).join('')}</div></div></div>`;
  }

  /* o que já foi escrito para a mesma pessoa ou loja: o programa pergunta e só preenche se clicar */
  const nomesHtml=()=>[...new Map((FNX.nomes||[]).map(x=>[igualTx(x.favorecido),x.favorecido])).values()].map(n=>`<option value="${E(n)}"></option>`).join('');
  // junta por descrição, guarda os valores já usados e compara com o valor digitado
  function sugestoes(d){
    const n=igualTx(d.favorecido);if(!n)return [];const m={},v=parseVal(d.valor),tem=v>0;
    (FNX.nomes||[]).forEach(x=>{const k=igualTx(x.descricao);if(x.tipo!==d.tipo||igualTx(x.favorecido)!==n||k===n||x.id===(FNX.drw&&FNX.drw.id))return;
      const o=m[k]=m[k]||{...x,dif:Infinity},df=tem?Math.abs(x.valor-v)/v:Infinity;if(df<o.dif){o.dif=df;o.valor=x.valor;o.data=x.data}});
    const L=Object.values(m).map(o=>({...o,bate:o.dif<0.0005?2:o.dif<=0.1?1:0}));
    if(tem)L.sort((a,b)=>b.bate-a.bate||(a.bate?a.dif-b.dif:0));
    const eu=L.find(x=>igualTx(x.descricao)===igualTx(d.descricao));
    // descrição já escolhida: só volta a perguntar se o valor for igual ao de outra coisa
    if(eu)return eu.bate===2?[]:L.filter(x=>x!==eu&&x.bate===2).slice(0,3).map(x=>({...x,outra:true}));
    return L.slice(0,3);
  }
  function sugHtml(d){
    const L=sugestoes(d);if(!L.length)return '';
    const tem=parseVal(d.valor)>0,M=L[0].bate,
      tx=L[0].outra?'Confira: este valor já foi usado para outra coisa. O que foi desta vez?':!tem?'Você já escreveu isto para este nome. O que foi desta vez?':M===2?'O valor é igual ao de outra vez. É isto mesmo?':M===1?'O valor é parecido com o de outra vez. É isto mesmo?':'O valor é diferente das outras vezes. O que foi desta vez?';
    return `<div style="margin-top:8px;padding:10px;border-radius:8px;background:var(--navy-soft);font-size:13px"><div style="margin-bottom:8px;font-weight:600">${tx}</div><div style="display:flex;flex-direction:column;gap:6px">${L.map((x,i)=>{const c=cat(x.categoria_id);return `<button type="button" class="btn sm" data-fin="usarSug" data-v="${i}" style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:2px 10px;text-align:left;white-space:normal;height:auto;padding:8px 10px"><span><b>${E(x.descricao)}</b>${c?' · '+E(c.nome):''}</span><span class="muted">${BRL(x.valor)} em ${x.data.slice(8,10)}/${x.data.slice(5,7)}${x.bate===2?' <b style="color:var(--in)">✓ mesmo valor</b>':x.bate===1?' · parecido':''}</span></button>`}).join('')}<button type="button" class="btn sm" data-fin="outraSug" style="align-self:flex-start;border-color:transparent;background:none">É outra coisa, vou escrever</button></div></div>`;
  }
  async function carregarNomes(){
    const sb=sbc(),esc=FNX.escopoOk();if(!sb||FNX.nomesK===esc)return;FNX.nomesK=esc;
    const r=await sb.from('fin_transacoes').select('id,favorecido,descricao,categoria_id,tipo,data,valor').eq('escopo',esc).not('favorecido','is',null).order('data',{ascending:false}).limit(1000);
    if(r.error){FNX.nomesK='';return}if(FNX.escopoOk()!==esc)return;
    FNX.nomes=r.data||[];const l=document.getElementById('fin-nomes');if(l)l.innerHTML=nomesHtml();atualizaSug();
  }
  function atualizaSug(){const b=document.getElementById('fin-sug');if(!b||!FNX.drw||FNX.drw.k!=='trans')return;lerForm();const h=sugHtml(FNX.drw.d);if(b._h!==h){b._h=h;b.innerHTML=h}}
  document.addEventListener('input',e=>{if(e.target&&['favorecido','descricao','valor'].includes(e.target.name)&&e.target.form&&e.target.form.id==='fin-form')atualizaSug()});
  function abrirTrans(t){
    const hoje=hojeISO();
    const base={tipo:'despesa',favorecido:'',descricao:'',valor:'',data:FNX.mes===hojeYM()?hoje:FNX.mes+'-01',categoria_id:'',pago_com:'Conta corrente',situacao:'pago',repeticao:'unica',dia:'',ate:'24',parcelas:'',primeira:''};
    if(t){
      Object.assign(base,{tipo:t.tipo,favorecido:t.favorecido||'',descricao:t.descricao,valor:fmtIn(t.valor),data:t.data,categoria_id:t.categoria_id||'',pago_com:t.cartao_id?'cartao:'+t.cartao_id:(t.pago_com||'Conta corrente'),situacao:t.situacao,repeticao:t.repeticao});
      if(t.cartao_id)base.soCartao=true;
      if(t.grupo_id)base.grupoInfo=t.repeticao==='parcelada'?`Parcela ${t.parcela_n} de ${t.parcela_total}. A alteração vale só para esta parcela.`:'Lançamento fixo mensal. A alteração vale só para este mês.';
    }else{base.dia=String(+base.data.slice(8,10));base.primeira=base.data}
    FNX.drw={k:'trans',id:t?t.id:null,d:base};if(FNX.nomesK!==FNX.escopoOk())FNX.nomes=[];desenharDrawer();carregarNomes();
  }
  function abrirCat(c){FNX.drw={k:'cat',id:c?c.id:null,d:{nome:c?c.nome:'',tipo:c?c.tipo:'despesa'}};desenharDrawer()}
  function abrirCartao(c){FNX.drw={k:'car',id:c?c.id:null,d:{nome:c?c.nome:'',limite:c&&c.limite?fmtIn(c.limite):'',fecha:c&&c.dia_fechamento?String(c.dia_fechamento):'',vence:c&&c.dia_vencimento?String(c.dia_vencimento):''}};desenharDrawer()}

  /* ---------- salvar ---------- */
  async function salvar(){
    lerForm();const D=FNX.drw;if(!D||D.salvando)return;const d=D.d,sb=sbc(),esc=FNX.escopoOk();
    const falha=m=>{D.err=m;D.salvando=false;desenharDrawer()};
    D.err='';
    try{
      if(D.k==='cat'){
        if(!String(d.nome||'').trim())return falha('Informe o nome da categoria.');
        D.salvando=true;desenharDrawer();
        const row={nome:d.nome.trim(),tipo:d.tipo};
        const r=D.id?await sb.from('fin_categorias').update(row).eq('id',D.id):await sb.from('fin_categorias').insert({...row,escopo:esc});
        if(r.error)throw r.error;fechar();FNX.ok.base='';render();say('Categoria salva.');return;
      }
      if(D.k==='car'){
        if(!String(d.nome||'').trim())return falha('Informe o nome do cartão.');
        let lim=0;if(String(d.limite||'').trim()){lim=parseVal(d.limite);if(isNaN(lim)||lim<0)return falha('Limite inválido.')}
        D.salvando=true;desenharDrawer();
        const row={nome:d.nome.trim(),limite:lim,dia_fechamento:d.fecha?+d.fecha:null,dia_vencimento:d.vence?+d.vence:null};
        const r=D.id?await sb.from('fin_cartoes').update(row).eq('id',D.id):await sb.from('fin_cartoes').insert({...row,escopo:esc});
        if(r.error)throw r.error;fechar();FNX.ok.base='';render();say('Cartão salvo.');return;
      }
      // transação
      d.favorecido=String(d.favorecido||'').trim();if(!String(d.descricao||'').trim())d.descricao=d.favorecido;
      if(!d.descricao)return falha('Informe a descrição ou o nome.');
      const v=parseVal(d.valor);if(isNaN(v)||v<=0)return falha('Informe um valor maior que zero.');
      if(!/^\d{4}-\d{2}-\d{2}$/.test(d.data||''))return falha('Informe a data.');
      let cartao_id=null,pago_com=d.pago_com||null;
      if(pago_com&&pago_com.startsWith('cartao:')){cartao_id=pago_com.slice(7);pago_com=null}
      const comum={escopo:esc,tipo:d.tipo,descricao:d.descricao.trim(),favorecido:d.favorecido||null,categoria_id:d.categoria_id||null,pago_com,cartao_id};
      if(D.id){
        D.salvando=true;desenharDrawer();
        const r=await sb.from('fin_transacoes').update({data:d.data,descricao:comum.descricao,favorecido:comum.favorecido,tipo:d.tipo,valor:v,situacao:d.situacao,categoria_id:comum.categoria_id,pago_com,cartao_id}).eq('id',D.id);
        if(r.error)throw r.error;
      }else{
        const rows=[];
        if(d.repeticao==='fixa'){
          const n=+d.ate||24,dia=+d.dia||+d.data.slice(8,10),gid=uuid(),ym0=d.data.slice(0,7);
          for(let i=0;i<n;i++){const ym=addMes(ym0,i),[y,m]=ym.split('-').map(Number);rows.push({...comum,data:ym+'-'+pad(Math.min(dia,ultimoDia(y,m))),valor:v,situacao:i===0?d.situacao:'pendente',repeticao:'fixa',grupo_id:gid})}
        }else if(d.repeticao==='parcelada'){
          const n=parseInt(String(d.parcelas).replace(/\D/g,''),10);if(!(n>=2&&n<=120))return falha('Digite o número de parcelas (de 2 a 120).');const p0=d.data,gid=uuid(),dia=+p0.slice(8,10),ym0=p0.slice(0,7);
          const tot=Math.round(v*100),base=Math.floor(tot/n);
          for(let i=0;i<n;i++){const ym=addMes(ym0,i),[y,m]=ym.split('-').map(Number);const cents=i===n-1?tot-base*(n-1):base;
            rows.push({...comum,data:ym+'-'+pad(Math.min(dia,ultimoDia(y,m))),valor:cents/100,situacao:i===0?d.situacao:'pendente',repeticao:'parcelada',grupo_id:gid,parcela_n:i+1,parcela_total:n})}
        }else rows.push({...comum,data:d.data,valor:v,situacao:d.situacao,repeticao:'unica'});
        D.salvando=true;desenharDrawer();
        const r=await sb.from('fin_transacoes').insert(rows);if(r.error)throw r.error;
      }
      fechar();FNX.ok.trans='';FNX.ok.dash='';FNX.ok.cart='';FNX.ok.fat='';FNX.nomesK='';render();say('Lançamento salvo.');
    }catch(e){falha('Não foi possível salvar. '+(e&&e.message?e.message:''))}
  }

  /* ---------- excluir ---------- */
  async function apagarTrans(modo,t){
    const sb=sbc();let q=sb.from('fin_transacoes').delete();
    if(modo==='uma')q=q.eq('id',t.id);else if(modo==='seguintes')q=q.eq('grupo_id',t.grupo_id).gte('data',t.data);else q=q.eq('grupo_id',t.grupo_id);
    const r=await q;if(r.error){say('Não foi possível excluir. '+r.error.message);return}
    FNX.ok.trans='';FNX.ok.dash='';FNX.ok.cart='';FNX.ok.fat='';render();say('Excluído.');
  }
  function pedirExcluirTrans(t){
    if(t.grupo_id){
      FNX.dlg={titulo:'Excluir lançamento',msg:t.repeticao==='parcelada'?'Esta compra está parcelada. O que você quer excluir?':'Este lançamento é fixo e se repete todo mês. O que você quer excluir?',botoes:[{l:'Cancelar',v:'x'},{l:'Só este',v:'uma'},{l:'Este e os próximos',v:'seguintes'},{l:'Todos',v:'todos',pri:true,perigo:true}],t,k:'trans'};
    }else FNX.dlg={titulo:'Excluir lançamento',msg:`Excluir "${t.descricao}" de ${BRL(t.valor)}? Não dá para desfazer.`,botoes:[{l:'Cancelar',v:'x'},{l:'Excluir',v:'uma',pri:true,perigo:true}],t,k:'trans'};
    desenharDrawer();
  }
  async function resolverDlg(v){
    const g=FNX.dlg;FNX.dlg=null;desenharDrawer();if(!g||v==='x')return;
    const sb=sbc();
    if(g.k==='trans')return apagarTrans(v,g.t);
    if(g.k==='pagar'){const r=await sb.from('fin_transacoes').update({situacao:'pago'}).in('id',g.ids);if(r.error)return say('Não foi possível pagar a fatura. '+r.error.message);FNX.ok.trans='';FNX.ok.dash='';FNX.ok.cart='';FNX.ok.fat='';render();say('Fatura paga.');return}
    if(g.k==='cat'){const r=await sb.from('fin_categorias').delete().eq('id',g.id);if(r.error)return say('Não foi possível excluir. '+r.error.message);FNX.ok.base='';FNX.ok.trans='';FNX.ok.dash='';FNX.ok.cart='';FNX.ok.fat='';render();say('Categoria excluída.')}
    if(g.k==='car'){const r=await sb.from('fin_cartoes').delete().eq('id',g.id);if(r.error)return say('Não foi possível excluir. '+r.error.message);FNX.ok.base='';FNX.ok.trans='';FNX.ok.dash='';FNX.ok.cart='';FNX.ok.fat='';render();say('Cartão excluído.')}
  }

  /* o menu ⋮ fica solto na tela (fixed) para a tabela não cortar Editar/Excluir */
  function posMenu(){
    const m=document.querySelector('#app .ng-menu');if(!m)return;
    const b=m.parentElement.querySelector('[data-fin=menu]');if(!b)return;
    const r=b.getBoundingClientRect();
    m.style.position='fixed';m.style.left='auto';m.style.bottom='auto';m.style.zIndex='50';
    m.style.right=Math.max(8,window.innerWidth-r.right)+'px';
    const h=m.getBoundingClientRect().height;
    m.style.top=((r.bottom+4+h>window.innerHeight)?Math.max(8,r.top-h-4):r.bottom+4)+'px';
  }
  window.addEventListener('scroll',()=>{if(FNX.menu){FNX.menu=null;render()}},true);

  /* ---------- eventos ---------- */
  document.addEventListener('click',e=>{
    const m=FNX.menu;
    const b=e.target.closest&&e.target.closest('[data-fin]');
    if(m&&!(e.target.closest&&e.target.closest('.ng-menu'))&&!(b&&b.dataset.fin==='menu'&&b.dataset.v===m)){FNX.menu=null;if(!b||b.dataset.fin==='menu')render()}
    if(!b)return;
    const a=b.dataset.fin,v=b.dataset.v;
    if(a==='fundo'){if(e.target===b){/* clique fora não fecha, evita perder o que foi digitado */}return}
    if(a==='escopo'){if(v==='empresa'&&!adm())return;FNX.escopo=v;FNX.cat='';FNX.menu=null;FNX.ok={base:'',trans:'',dash:'',cart:'',fat:''};FNX.hist=[];FNX.cartaoSel=null;FNX.cpend=[];FNX.fat=[];FNX.cats=[];FNX.cartoes=[];FNX.trans=[];render();return}
    if(a==='mes'){FNX.mes=addMes(FNX.mes,+v);FNX.menu=null;FNX.ok.trans='';FNX.ok.dash='';FNX.ok.cart='';FNX.ok.fat='';render();return}
    if(a==='tipo'){FNX.tipo=v;if(FNX.cat){const c=FNX.cats.find(x=>x.id===FNX.cat);if(!c||(v&&c.tipo!==v))FNX.cat=''}render();return}
    if(a==='ver'){abreTudo(v,b.dataset.g);return}
    if(a==='menu'){FNX.menu=FNX.menu===v?null:v;render();posMenu();return}
    if(a==='usarSug'){lerForm();const d=FNX.drw&&FNX.drw.d,x=d&&sugestoes(d)[+v];if(!x)return;d.descricao=x.descricao;if(x.categoria_id&&cat(x.categoria_id))d.categoria_id=x.categoria_id;desenharDrawer();return}
    if(a==='outraSug'){const f=document.getElementById('fin-form');if(f){f.elements.descricao.focus();f.elements.descricao.select()}return}
    if(a==='nova'){FNX.menu=null;abrirTrans(null);return}
    if(a==='fatAbrir'){const c=cartao(v);if(!c)return;fechaTudo();FNX.menu=null;FNX.cartaoSel=v;FNX.fm=b.dataset.fat;escondeDica();FNX.ok.fat='';FNX.fat=[];ui.tab='fin-cart';render();return}
    if(a==='fatPagar'){FNX.menu=null;const g=efetivas(FNX.trans,FNX.mes).find(x=>x.id===v);render();if(g&&g.ids.length){const c=cartao(g.cartao_id),tot=FNX.trans.filter(t=>g.ids.includes(t.id)).reduce((x,t)=>x+Number(t.valor),0);FNX.dlg={titulo:'Pagar fatura',msg:`Marcar como paga a fatura de ${nomeMes(g.fat)} do cartão ${c.nome}? São ${g.ids.length} ${g.ids.length===1?'lançamento':'lançamentos'}, total de ${BRL(tot)}.`,botoes:[{l:'Cancelar',v:'x'},{l:'Pagar fatura',v:'sim',pri:true}],ids:g.ids,k:'pagar'};desenharDrawer()}return}
    if(a==='cartAbrir'){const c=cartao(v);if(!c)return;FNX.menu=null;const p=FNX.cpend.filter(t=>t.cartao_id===c.id);FNX.cartaoSel=c.id;FNX.fm=p.length?p.map(t=>fatM(t.data,c)).sort()[0]:fatM(hojeISO(),c);FNX.ok.fat='';FNX.fat=[];render();return}
    if(a==='cartVoltar'){FNX.cartaoSel=null;FNX.menu=null;FNX.ok.cart='';render();return}
    if(a==='fmes'){FNX.fm=addMes(FNX.fm,+v);FNX.menu=null;FNX.ok.fat='';render();return}
    if(a==='cartPagar'){const c=cartao(v);if(c)pedirPagarFatura(c,b.dataset.fat==='1');return}
    if(a==='cartLanc'){const c=cartao(FNX.cartaoSel);if(!c)return;abrirTrans(null);const d=FNX.drw.d,h=hojeISO();d.tipo='despesa';d.soCartao=true;d.pago_com='cartao:'+c.id;d.situacao='pendente';d.data=(fatM(h,c)===FNX.fm)?h:FNX.fm+'-01';d.dia=String(+d.data.slice(8,10));d.primeira=d.data;desenharDrawer();return}
    if(a==='catNova'){FNX.menu=null;abrirCat(null);return}
    if(a==='carNovo'){FNX.menu=null;abrirCartao(null);return}
    if(a==='editar'){FNX.menu=null;const t=FNX.trans.concat(FNX.fat,FNX.hist||[]).find(x=>x.id===v);render();if(t)abrirTrans(t);return}
    if(a==='excluir'){FNX.menu=null;const t=FNX.trans.concat(FNX.fat).find(x=>x.id===v);render();if(t)pedirExcluirTrans(t);return}
    if(a==='catEditar'){FNX.menu=null;render();const c=cat(v);if(c)abrirCat(c);return}
    if(a==='carEditar'){FNX.menu=null;render();const c=cartao(v);if(c)abrirCartao(c);return}
    if(a==='catExcluir'){FNX.menu=null;render();const c=cat(v);if(c){FNX.dlg={titulo:'Excluir categoria',msg:`Excluir a categoria "${c.nome}"? Os lançamentos dela ficam sem categoria.`,botoes:[{l:'Cancelar',v:'x'},{l:'Excluir',v:'sim',pri:true,perigo:true}],id:c.id,k:'cat'};desenharDrawer()}return}
    if(a==='carExcluir'){FNX.menu=null;render();const c=cartao(v);if(c){FNX.dlg={titulo:'Excluir cartão',msg:`Excluir o cartão "${c.nome}"? Os lançamentos dele ficam sem cartão.`,botoes:[{l:'Cancelar',v:'x'},{l:'Excluir',v:'sim',pri:true,perigo:true}],id:c.id,k:'car'};desenharDrawer()}return}
    if(a==='catPadrao'){(async()=>{const esc=FNX.escopoOk(),rows=CATS_PADRAO[esc].map(([nome,tipo])=>({escopo:esc,nome,tipo}));const r=await sbc().from('fin_categorias').insert(rows);if(r.error)return say('Não foi possível criar. '+r.error.message);FNX.ok.base='';render();say('Categorias criadas.')})();return}
    if(a==='fechar'){fechar();return}
    if(a==='dlg'){resolverDlg(v);return}
    if(a==='fTipo'||a==='fSit'||a==='fRep'||a==='cTipo'){
      lerForm();const d=FNX.drw&&FNX.drw.d;if(!d)return;
      if(a==='fTipo'){d.tipo=v;d.categoria_id='';if(v==='receita'&&String(d.pago_com).startsWith('cartao:'))d.pago_com='Conta corrente'}
      if(a==='fSit')d.situacao=v;
      if(a==='cTipo')d.tipo=v;
      if(a==='fRep'){d.repeticao=v;if(v==='fixa')d.dia=String(+String(d.data).slice(8,10)||1);if(v==='parcelada')d.primeira=d.data}
      desenharDrawer();return;
    }
  });
  document.addEventListener('click',e=>{const g=e.target&&e.target.closest&&e.target.closest('[data-a=go]');if(g&&FNX.cartaoSel){FNX.cartaoSel=null;FNX.ok.cart=''}},true);
  document.addEventListener('submit',e=>{if(e.target&&e.target.id==='fin-form'){e.preventDefault();salvar()}});
  document.addEventListener('change',e=>{const t=e.target;if(t&&t.name==='pago_com'&&FNX.drw&&FNX.drw.k==='trans'&&!FNX.drw.id&&String(t.value).startsWith('cartao:')){lerForm();FNX.drw.d.situacao='pendente';desenharDrawer();return}if(t&&t.hasAttribute&&t.hasAttribute('data-fin-cat')){FNX.cat=t.value;render()}if(t&&t.hasAttribute&&t.hasAttribute('data-fin-ctipo')){FNX.ctipo=t.value;render()}});
  let tq;
  document.addEventListener('input',e=>{
    const t=e.target;if(!t||t.getAttribute==null||!t.hasAttribute('data-fin-q'))return;
    FNX.q=t.value;clearTimeout(tq);tq=setTimeout(()=>{render();const i=document.querySelector('[data-fin-q]');if(i){i.focus();try{i.setSelectionRange(i.value.length,i.value.length)}catch(_){}}},220);
  });
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&(FNX.drw||FNX.dlg)){if(FNX.dlg){FNX.dlg=null;desenharDrawer()}else fechar()}});
})();
