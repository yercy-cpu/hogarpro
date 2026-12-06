const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {parse}=require('@babel/parser');
const {dictionaries}=require('./i18nHarness.cjs');
const dictionariesByLanguage=dictionaries();
function walk(node,visit){if(!node||typeof node!=='object')return;visit(node);for(const[key,value]of Object.entries(node))if(!['loc','extra','comments'].includes(key)){if(Array.isArray(value))value.forEach(child=>walk(child,visit));else if(value&&typeof value==='object')walk(value,visit);}}
test('Quechua has the same structured keys, UI messages and variables as Spanish and English',()=>{
 function entries(node,prefix=''){return Object.entries(node).flatMap(([key,value])=>typeof value==='string'?[[prefix+key,value]]:entries(value,prefix+key+'/'));}
 const source=entries(dictionariesByLanguage.es);
 for(const language of ['en','qu']){const other=new Map(entries(dictionariesByLanguage[language]));assert.deepEqual([...other.keys()].sort(),source.map(([key])=>key).sort());for(const[key,value]of source){assert.ok(other.get(key).trim(),key);assert.deepEqual(other.get(key).match(/\{\w+\}/g)||[],value.match(/\{\w+\}/g)||[],key);}}
});
test('all application sections reference translated text instead of raw Spanish JSX',()=>{
 const untranslated=[],missing=[];
 for(const file of ['App','Auth','Profile','Requests','Catalog','ui/Primitives','ui/Badges','ui/CatalogCards','catalog/CatalogPage','catalog/ProfessionalProfile','catalog/HowItWorks','requests/RequestWizard','requests/RequestList','requests/RequestDetail','requests/ProfessionalPanel','admin/AdminShell','admin/AdminOverview','admin/AdminSectionTable','admin/AdminRequestDetail','admin/AdminCategories','ServiceWorkflow','Agenda','ConfirmationDialog']){
  const ast=parse(readFileSync(`src/components/${file}.tsx`,'utf8'),{sourceType:'module',plugins:['typescript','jsx']});
  walk(ast,node=>{if(node.type==='JSXText'&&/[a-záéíóúñ]/i.test(node.value))untranslated.push(`${file}: ${node.value.trim()}`);if(node.type==='CallExpression'&&node.callee.name==='tx'&&node.arguments[0]?.type==='StringLiteral'){const text=node.arguments[0].value;if(!['HogarPro','HP-'].includes(text)&&!Object.hasOwn(dictionariesByLanguage.es.ui,text))missing.push(`${file}: ${text}`);}});
 }
 assert.deepEqual(untranslated,[]);assert.deepEqual(missing,[]);
});
test('server rendering covers login, registration, catalog, profiles, wizard, requests and professional dashboard in Quechua',async()=>{
 const {createServer}=await import('vite');
 const React=require('react'),{renderToStaticMarkup}=require('react-dom/server');
 const categories=[{id:1,slug:'gasfiteria',name:'Gasfitería'}];
 const professional={id:2,name:'Carlos Quispe',district:'Tamburco',bio:'Mi descripción personal.',experience_years:5,available:true,rating:4.8,review_count:2,categories};
 const request={id:1,client_id:1,professional_id:2,category_id:1,category_name:'Gasfitería',client_name:'Lucía',professional_name:'Carlos Quispe',description:'Descripción escrita por el cliente.',address:'Calle 123',district:'Tamburco',reference:'',preferred_when:'soon',preferred_date:null,preferred_time:null,client_phone:'999999998',professional_phone:'999999997',status:'pending',created_at:'2026-11-16 20:00:00',events:[{id:1,status:'pending',note:'Solicitud enviada al profesional.',created_at:'2026-11-16 20:00:00',actor_name:'Lucía'}],attachments:[]};
 const client={id:1,name:'Lucía',email:'demo@hogarpro.local',phone:'999999999',role:'client',district:'Tamburco'};
 const hooks=`export function useQuery(){return new URLSearchParams('id=1&profesional=2');} export function useResource(path){const c=${JSON.stringify(categories)},p=${JSON.stringify(professional)},r=${JSON.stringify(request)};return {data:path?.endsWith('/reviews')?{reviews:[]}:path?.includes('/slots')?{slots:['09:00','10:00']}:path==='/me/agenda'?{bookings:[]}:path==='/me/schedule'?{weekly:[],blocks:[]}:path==='/categories'?{categories:c}:path?.startsWith('/professionals/')?{professional:p}:path?.startsWith('/professionals')?{professionals:[p]}:path==='/requests'?{requests:globalThis.__dashboardRequests||[r]}:path?.startsWith('/requests/')?{request:r}:null,loading:false,error:null,retry(){}};}`;
 const server=await createServer({configFile:false,appType:'custom',server:{middlewareMode:true,watch:null},oxc:{jsx:{runtime:'automatic'}},plugins:[{name:'test-resource-fixtures',enforce:'pre',transform(_code,id){if(id.replaceAll('\\','/').endsWith('/src/lib/hooks.ts'))return {code:hooks,map:null};}}]});
 try {
  const messages=await server.ssrLoadModule('/src/i18n/messages.ts');
  const {I18nProvider}=await server.ssrLoadModule('/src/i18n/I18n.tsx');
  const auth=await server.ssrLoadModule('/src/components/Auth.tsx'),catalog=await server.ssrLoadModule('/src/components/Catalog.tsx'),profile=await server.ssrLoadModule('/src/components/Profile.tsx'),requests=await server.ssrLoadModule('/src/components/Requests.tsx');
  const {Badge}=await server.ssrLoadModule('/src/components/UI.tsx');
  const {default:AccessibilityToggle}=await server.ssrLoadModule('/src/components/AccessibilityToggle.tsx');
  const icons=new Set();
  for(const status of ['pending','accepted','rejected','cancelled','completed']){
    const html=renderToStaticMarkup(React.createElement(I18nProvider,{initialLanguage:'es'},React.createElement(Badge,{status})));
    assert.ok(html.includes(`data-status-icon="${status}"`));assert.ok(html.includes('aria-hidden="true"'));
    icons.add(/<path d="([^"]+)"/.exec(html)[1]);
  }
  assert.equal(icons.size,5,'Each request status has a distinct icon as well as text');
  const inProgressBadge=renderToStaticMarkup(React.createElement(I18nProvider,{initialLanguage:'es'},React.createElement(Badge,{status:'in_progress'})));
  assert.ok(inProgressBadge.includes('data-status-icon="in_progress"'));
  assert.ok(inProgressBadge.includes('tone-info'));
  assert.ok(inProgressBadge.includes('M10 8.5 16 12l-6 3.5V8.5Z'));
  const control=renderToStaticMarkup(React.createElement(I18nProvider,{initialLanguage:'es'},React.createElement(AccessibilityToggle)));
  assert.ok(control.includes('aria-pressed="false"'));assert.ok(control.includes('aria-label="Alto contraste"'));assert.ok(control.includes('type="button"'));
  messages.setLanguage('qu');
  const scenarios=[['login',auth.Auth,{},'Yaykuy'],['register',auth.Auth,{register:true},'Cuentaykita kichay'],['catalog',catalog.Catalog,{},'Wasiykipa munasqan yanapay'],['professional profile',catalog.ProfessionalProfile,{user:client},'Yanapayta mañakuy'],['my profile',profile.Profile,{user:client},'Hukmanyachiykunata waqaychay'],['wizard',requests.RequestWizard,{user:client},'MUSUQ MAÑAKUY'],['requests',requests.RequestList,{user:client},'Mañakuyniykuna'],['request details',requests.RequestDetail,{user:client},'Yanapaypa willakuyninkuna'],['professional dashboard',requests.ProfessionalPanel,{user:{...client,role:'professional',available:true},onAvailability(){}},'Kutichinapaq mañakuykuna'],['how it works',catalog.HowItWorks,{},'KAYHINAM HOGARPRO LLAMKAN']];
  for(const[name,Component,props,expected]of scenarios){const html=renderToStaticMarkup(React.createElement(I18nProvider,{initialLanguage:'qu'},React.createElement(Component,props)));assert.ok(html.includes(expected),`${name}: expected ${expected}`);if(name==='request details')assert.ok(html.includes(request.description),'User text must remain unchanged');}
  const workflowModule=await server.ssrLoadModule('/src/components/ServiceWorkflow.tsx');
  const Workflow=workflowModule.default;
  const {BookingTime}=workflowModule;
  const bookingEs=renderToStaticMarkup(React.createElement(I18nProvider,{initialLanguage:'es'},React.createElement(BookingTime,{start:'2099-11-03 12:00:00',end:'2099-11-03 13:00:00'})));
  const bookingEn=renderToStaticMarkup(React.createElement(I18nProvider,{initialLanguage:'en'},React.createElement(BookingTime,{start:'2099-11-03 12:00:00',end:'2099-11-03 13:00:00'})));
  assert.match(bookingEs,/12:00\s*—\s*13:00/);
  assert.match(bookingEn,/12:00\s*PM\s*—\s*01:00\s*PM/i);
  const quote={id:7,amount:125.5,scope:'Reparación acordada.',conditions:'Incluye materiales.',starts_at:'2099-11-03 09:00:00',ends_at:'2099-11-03 10:00:00',status:'pending'};
  const renderWorkflow=(r,u,language='es')=>renderToStaticMarkup(React.createElement(I18nProvider,{initialLanguage:language},React.createElement(Workflow,{request:{...request,...r},user:u,reload(){}})));
  const quoteClient=renderWorkflow({status:'quoted',quotes:[quote]},client);
 assert.ok(quoteClient.includes('Aceptar cotización'));assert.ok(quoteClient.includes('125.50'));assert.ok(quoteClient.includes(quote.conditions));
  const quoteProfessional=renderWorkflow({status:'quoted',quotes:[quote]},{...client,role:'professional'});
 assert.ok(!quoteProfessional.includes('Aceptar cotización'));assert.ok(quoteProfessional.includes('Preparar nueva cotización'));
  assert.ok(quoteProfessional.includes('Abrir calendario'));
  assert.ok(quoteProfessional.includes('Selecciona primero una fecha'));
  assert.ok(quoteProfessional.includes('Primero selecciona la fecha propuesta'));
  const timeSelect=quoteProfessional.match(/<select[^>]*aria-describedby="quote-time-help"[^>]*>/)[0];
  assert.ok(!timeSelect.includes('disabled'),'The time selector must explain missing prerequisites instead of becoming an inert control');
  const dated=renderWorkflow({status:'pending',preferred_date:'2099-11-03'},{...client,role:'professional'});
  assert.ok(dated.includes('value="09:00"'));

  const booked=renderWorkflow({status:'contracted',quotes:[{...quote,status:'accepted'}],booking_start:quote.starts_at,booking_end:quote.ends_at},{...client,role:'professional'});
  assert.ok(booked.includes('Iniciar desplazamiento'));assert.ok(!booked.includes('Preparar cotización'));
  const awaiting=renderWorkflow({status:'awaiting_confirmation'},client);
  assert.ok(awaiting.includes('Confirmar servicio finalizado'));
  const done=renderWorkflow({status:'completed'},client);
 assert.ok(done.includes('Publicar reseña'));assert.ok(!done.includes('Aceptar cotización'));
  const reviewed=renderWorkflow({status:'completed',review:{rating:4,comment:'Comentario propio del cliente.'}},client);
  assert.ok(reviewed.includes('Comentario propio del cliente.'));assert.ok(!reviewed.includes('Publicar reseña'));
  assert.ok(renderWorkflow({status:'quoted',quotes:[quote]},client,'en').includes('Accept quote'));
  assert.ok(renderWorkflow({status:'quoted',quotes:[quote]},client,'qu').includes('Chaninpa willakuyninta chaskiy'));
  const {NavigationLinks}=await server.ssrLoadModule('/src/components/App.tsx');
  const renderLinks=user=>renderToStaticMarkup(React.createElement(I18nProvider,{initialLanguage:'es'},React.createElement(NavigationLinks,{user,path:'/agenda',home:user?.role==='professional'?'/panel-profesional':'/'})));
  const professionalLinks=renderLinks({...client,role:'professional'});
  assert.ok(!professionalLinks.includes('href="/servicios"'),'Professionals should not have a customer catalog link');
  assert.ok(professionalLinks.includes('href="/agenda"'));assert.ok(professionalLinks.includes('aria-current="page"'));
  assert.ok(renderLinks(client).includes('href="/servicios"'));
  assert.ok(!renderLinks(null).includes('href="/agenda"'),'Agenda is an authenticated destination');
  const {ConfirmationDialog}=await server.ssrLoadModule('/src/components/ConfirmationDialog.tsx');
  const confirmation=renderToStaticMarkup(React.createElement(I18nProvider,{initialLanguage:'es'},React.createElement(ConfirmationDialog,{message:'¿Confirmas que el servicio fue completado?',confirmLabel:'Confirmar servicio finalizado',onAnswer(){}})));
  assert.ok(confirmation.includes('<dialog'));assert.ok(confirmation.includes('aria-labelledby='));assert.ok(confirmation.includes('aria-describedby='));
  assert.ok(confirmation.includes('Volver sin cambios'));assert.ok(confirmation.includes('Confirmar servicio finalizado'));
  assert.ok(!readFileSync('src/components/ServiceWorkflow.tsx','utf8').includes('window.confirm'));
  const proDashboard=renderToStaticMarkup(React.createElement(I18nProvider,{initialLanguage:'es'},React.createElement(requests.ProfessionalPanel,{user:{...client,role:'professional'},onAvailability(){}})));
  assert.ok(!proDashboard.includes('Configurar horarios y bloqueos'),'Availability settings belong on Agenda, not the dashboard footer');
  const home=renderToStaticMarkup(React.createElement(I18nProvider,{initialLanguage:'es'},React.createElement(catalog.Home,{user:client})));
  assert.ok(home.includes('action="/servicios"'));assert.ok(home.includes('name="q"'));
  assert.ok(home.includes('/servicios?categoria=gasfiteria'));
  const {ServiceCard}=await server.ssrLoadModule('/src/components/UI.tsx');
  const customCatHtml=renderToStaticMarkup(React.createElement(I18nProvider,{initialLanguage:'es'},React.createElement(ServiceCard,{category:{id:1,slug:'gasfiteria',name:'Gasfitería editada',description:'Descripción actualizada desde administración.'}})));
  assert.ok(customCatHtml.includes('Gasfitería editada'));
  assert.ok(customCatHtml.includes('Descripción actualizada desde administración.'));
  assert.ok(home.includes('Tu solicitud pendiente'));assert.ok(home.includes('/solicitud?id=1'));
  const bookedRequest={...request,status:'contracted',preferred_when:'soon',booking_start:'2099-11-03 09:00:00',booking_end:'2099-11-03 10:00:00'};
  const dateApi=await server.ssrLoadModule('/src/lib/api.ts');
  assert.match(dateApi.appointment(bookedRequest,'es'),/03\/11\/2099.*09:00/);
  const dashboard=(available,items)=>{
   globalThis.__dashboardRequests=items;
   try{return renderToStaticMarkup(React.createElement(I18nProvider,{initialLanguage:'es'},React.createElement(requests.ProfessionalPanel,{user:{...client,role:'professional',available},onAvailability(){}})));}
   finally{delete globalThis.__dashboardRequests;}
  };
  for(const available of [true,false]){
   const empty=dashboard(available,[]);
   assert.ok(empty.includes(available?'aria-checked="true"':'aria-checked="false"'));
   assert.ok(empty.includes('Todo al día'));assert.ok(empty.includes('Aquí verás los servicios que tus clientes confirmen.'));
   if(!available){assert.ok(empty.includes('Activa tu disponibilidad'));assert.ok(empty.includes('data-paused-prompt="true"'));assert.ok(empty.includes('los clientes podrán enviarte nuevas solicitudes'));}
   const waiting=dashboard(available,[request,{...request,id:2}]);
   assert.ok(waiting.includes('Revisar 2 solicitudes'));assert.ok(waiting.includes('data-priority="requests"'));
   assert.ok(waiting.includes('/mis-solicitudes?estado=pending'));assert.ok(!waiting.includes('data-paused-prompt="true"'));
  }
  const appointment={...request,id:20,status:'contracted',category_name:'Limpieza',client_name:'Cliente de prueba',booking_start:'2099-11-03 09:00:00',booking_end:'2099-11-03 10:00:00'};
  const next=dashboard(true,[appointment]);
  assert.ok(next.includes('data-priority="appointment"'));assert.ok(next.includes('Ver próxima atención'));
  assert.ok(next.includes('Limpieza'));assert.ok(next.includes('09:00')||next.includes('9:00'));
  assert.ok(next.includes('/solicitud?id=20'));
  const english=['Sign in','Create your account','The help your home needs','Request a service','Save changes','NEW REQUEST','My requests','Service details','Requests awaiting a response','HOW HOGARPRO WORKS'];
  for(const[index,[name,Component,props]]of scenarios.entries()){const html=renderToStaticMarkup(React.createElement(I18nProvider,{initialLanguage:'en'},React.createElement(Component,props)));assert.ok(html.includes(english[index]),`${name}: English should also cover this section`);}
  // Initial Spanish hydration must not pick up the global saved Quechua language.
  const spanish=renderToStaticMarkup(React.createElement(I18nProvider,{initialLanguage:'es'},React.createElement(auth.Auth)));
  assert.ok(spanish.includes('Inicia sesión'));assert.ok(!spanish.includes('Yaykuy'));
 } finally {await server.close();}
});
