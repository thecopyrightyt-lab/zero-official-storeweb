let currentCategory='all',toastTimer;
function go(name){const page=document.getElementById('page-'+name);const nav=document.getElementById('nav-'+name);if(!page||!nav)return;document.querySelectorAll('.page').forEach(p=>p.classList.remove('active'));page.classList.add('active');document.querySelectorAll('.nav-btn').forEach(b=>b.classList.remove('active'));nav.classList.add('active');window.scrollTo({top:0,behavior:'smooth'})}
function switchMembershipPath(path){
 const monthly=path==='monthly';
 document.getElementById('path-monthly').classList.toggle('active',monthly);
 document.getElementById('path-loyalty').classList.toggle('active',!monthly);
 document.getElementById('path-tab-monthly').classList.toggle('active',monthly);
 document.getElementById('path-tab-loyalty').classList.toggle('active',!monthly);
 document.getElementById('path-tab-monthly').setAttribute('aria-selected',String(monthly));
 document.getElementById('path-tab-loyalty').setAttribute('aria-selected',String(!monthly));
}
function membershipAction(tier){if(tier==='FREE'){notify('You are viewing the FREE membership preview.');return}notify(tier+' membership is a preview. Subscription checkout will be enabled after pricing, terms and secure billing are configured.')}
function notify(msg){let t=document.getElementById('toast');t.textContent=msg;t.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.classList.remove('show'),3200)}
const GAME_DATA={
 'BGMI':{currency:'UC',fields:['Player ID'],hint:'Enter your in-game character ID.'},
 'Free Fire':{currency:'Diamonds',fields:['Player ID'],hint:'Enter your Free Fire player ID.'},
 'Mobile Legends':{currency:'Diamonds',fields:['User ID','Zone ID'],hint:'Enter both IDs exactly as shown in your game profile.'},
 'Genshin Impact':{currency:'Genesis Crystals',fields:['UID','Server'],hint:'Choose the correct server for your account.'},
 'Honkai: Star Rail':{currency:'Oneiric Shards',fields:['UID','Server'],hint:'Choose the correct server for your account.'},
 'Valorant':{currency:'VP',fields:['Riot ID','Region'],hint:'Availability and region restrictions must be confirmed before selling.'},
 'Call of Duty Mobile':{currency:'CP',fields:['Player UID','Region'],hint:'Use the UID and region supported by the supplier.'},
 'Roblox':{currency:'Robux',fields:['Username'],hint:'Check the username carefully before any purchase.'}
};
let selectedGame='',selectedTier='',selectedSku='',selectedRequiredFields=[],packageLoadToken=0;
function packageInfo(game){const data=GAME_DATA[game];if(!data){notify('Game details are being prepared.');return}selectedGame=game;selectedTier='';selectedSku='';selectedRequiredFields=[];document.getElementById('detailTitle').textContent=game;document.getElementById('detailCurrency').textContent=data.currency;document.getElementById('detailHint').textContent=data.hint;document.getElementById('packageList').textContent='Loading verified packages…';document.getElementById('detailFields').replaceChildren();document.getElementById('selectedPackage').textContent='Choose a package';document.getElementById('detailBackdrop').classList.add('open');document.body.classList.add('modal-open');loadZeroPackages(game,++packageLoadToken);}
async function loadZeroPackages(game,loadToken){const list=document.getElementById('packageList');try{if(!zeroSupabase)throw new Error('Catalogue is not ready');const {data,error}=await zeroSupabase.from('product_catalog').select('sku,game,package_name,price_inr,required_fields').eq('game',game).eq('active',true).order('price_inr',{ascending:true});if(loadToken!==packageLoadToken)return;if(error)throw error;if(!data||!data.length){list.textContent='No verified packages are available for this game yet. ZERO will list packages after supplier pricing is confirmed.';return;}list.replaceChildren();data.forEach(product=>{const button=document.createElement('button');button.type='button';button.className='package-option';const name=document.createElement('strong');name.textContent=String(product.package_name||'Package');const price=document.createElement('small');price.textContent=formatZeroRupees(product.price_inr);button.append(name,price);button.addEventListener('click',()=>chooseTier(product,button));list.appendChild(button);});}catch(err){if(loadToken!==packageLoadToken)return;console.error('ZERO catalogue:',err);list.textContent='Packages could not be loaded. Please try again later.';}}
function chooseTier(product,button){selectedTier=product.package_name;selectedSku=product.sku;selectedRequiredFields=Array.isArray(product.required_fields)?product.required_fields.filter(field=>typeof field==='string'&&/^[a-z][a-z0-9_]{0,31}$/.test(field)):[];document.querySelectorAll('.package-option').forEach(x=>x.classList.remove('selected'));button.classList.add('selected');document.getElementById('selectedPackage').textContent=String(product.package_name||'Package')+' · '+formatZeroRupees(product.price_inr);const labels={player_id:'Player ID',zone_id:'Zone ID',server:'Server',region:'Region'};const fields=document.getElementById('detailFields');fields.replaceChildren();selectedRequiredFields.forEach((field,i)=>{const labelText=labels[field]||field.replaceAll('_',' ');const label=document.createElement('label');label.className='detail-label';label.htmlFor='detailField'+i;label.textContent=labelText;const input=document.createElement('input');input.className='detail-input';input.id='detailField'+i;input.dataset.field=field;input.placeholder='Enter '+labelText.toLowerCase();input.autocomplete='off';input.maxLength=128;fields.append(label,input);});}
function closeDetails(){packageLoadToken++;document.getElementById('detailBackdrop').classList.remove('open');document.body.classList.remove('modal-open')}
async function continueDemo(){
 if(!selectedSku){notify('Please select an available package first.');return;}
 if(!zeroSupabase||!zeroAuthReady){notify('Secure sign-in is not ready. Please refresh and try again.');return;}
 const button=document.querySelector('.detail-actions .btn:last-child');
 if(!button||button.disabled)return;
 const originalLabel=button.textContent;
 button.disabled=true;
 button.textContent='CREATING…';
 try{
  const {data:authData,error:authError}=await zeroSupabase.auth.getUser();
  if(authError)throw authError;
  const user=authData?.user;
  if(!user){notify('Please sign in with Google before creating an order.');return;}
  const inputs=[...document.querySelectorAll('#detailFields input')];
  const playerDetails={};
  inputs.forEach(input=>playerDetails[input.dataset.field]=input.value.trim());
  if(selectedRequiredFields.some(field=>!playerDetails[field])){
   notify('Please fill in all required player details.');
   return;
  }
  if(!crypto.randomUUID){
   notify('Secure order creation is not supported on this browser.');
   return;
  }
  const {data,error}=await zeroSupabase.functions.invoke('create-order',{
   body:{sku:selectedSku,idempotency_key:crypto.randomUUID(),player_details:playerDetails}
  });
  if(error)throw error;
  if(data?.error)throw new Error('Order could not be created.');
  if(!data?.order?.id)throw new Error('Order confirmation was not received.');
  closeDetails();
  await loadZeroOrders(user);
  notify('Order created: '+data.order.id+'. Payment is not enabled yet.');
 }catch(err){
  console.error('ZERO order creation:',err);
  notify('Could not create the order. Please check your connection and try again.');
 }finally{
  button.disabled=false;
  button.textContent=originalLabel;
 }
}
function setCategory(cat,button){currentCategory=cat;document.querySelectorAll('.chip').forEach(c=>c.classList.remove('active'));button.classList.add('active');filterGames()}
function filterGames(){let q=document.getElementById('gameSearch').value.toLowerCase();let visible=0;document.querySelectorAll('.game').forEach(card=>{let ok=(currentCategory==='all'||card.dataset.category===currentCategory)&&card.dataset.name.includes(q);card.classList.toggle('hidden',!ok);if(ok)visible++});document.getElementById('noGames').classList.toggle('hidden',!!visible)}
function sendChat(e){e.preventDefault();let input=document.getElementById('chatInput');let value=input.value.trim();if(!value)return;let chat=document.getElementById('chat');let bubble=document.createElement('div');bubble.className='bubble me';bubble.textContent=value;chat.appendChild(bubble);input.value='';chat.scrollTop=chat.scrollHeight;setTimeout(()=>notify('Demo only: live customer support is not connected yet.'),150)}

function toggleZeroChat(force){const panel=document.getElementById('zeroChatPanel');const open=typeof force==='boolean'?force:!panel.classList.contains('open');panel.classList.toggle('open',open);document.body.classList.toggle('support-open',open);document.getElementById('zeroChatLaunch').setAttribute('aria-expanded',String(open));if(open)setTimeout(()=>document.getElementById('zeroChatInput').focus(),50)}
function zeroAddMessage(text,who){const log=document.getElementById('zeroChatLog');const node=document.createElement('div');node.className='zero-chat-msg'+(who==='user'?' user':'');node.textContent=text;log.appendChild(node);log.scrollTop=log.scrollHeight}
function zeroSupportReply(message){const q=message.toLowerCase();if(q.includes('order')||q.includes('status'))return 'To check an order, you will need your ZERO order ID and the account used at checkout. Order lookup is not connected yet, so please contact the store team with those details. Do not share passwords or OTPs.';if(q.includes('payment')||q.includes('refund'))return 'If money was deducted, keep your payment reference/UTR and do not pay again until the transaction is checked. Live payment verification and refunds are not connected in this preview.';if(q.includes('delay')||q.includes('top-up')||q.includes('topup')||q.includes('not received'))return 'Please keep your order ID and in-game Player ID ready. Never share your game password or OTP. Automatic supplier fulfilment is not connected yet, so the support team must verify the order.';if(q.includes('member')||q.includes('vip')||q.includes('plus')||q.includes('loyalty'))return 'ZERO Membership has FREE, PLUS and VIP tiers planned. Subscription billing and loyalty-point tracking are still in preview and are not active yet.';if(q.includes('hindi')||q.includes('नमस्ते'))return 'नमस्ते! ऑर्डर, पेमेंट या टॉप-अप की समस्या के लिए अपना ऑर्डर ID तैयार रखें। अपना पासवर्ड या OTP कभी साझा न करें। लाइव सपोर्ट अभी कनेक्ट नहीं है।';return 'Thanks for contacting ZERO! I can guide you on order status, payment issues, delayed top-ups and membership. This is an early support demo, not a live AI agent, and it cannot access customer orders yet.'}
async function askJarvis(message){
 const value=String(message||'').trim();
 if(!value)return;
 zeroAddMessage(value,'user');
 if(!zeroSupabase||!zeroAuthReady){
  zeroAddMessage('Please sign in to your ZERO account to use live JARVIS.AI support. Never share your password or OTP.','bot');
  return;
 }
 const input=document.getElementById('zeroChatInput');
 const send=document.querySelector('.zero-chat-form button[type="submit"]');
 if(send)send.disabled=true;
 try{
  const {data,error}=await zeroSupabase.functions.invoke('jarvis-ai',{body:{message:value}});
  if(error)throw error;
  if(typeof data?.reply!=='string'||!data.reply.trim())throw new Error('No assistant reply');
  zeroAddMessage(data.reply,'bot');
 }catch(err){
  console.error('JARVIS.AI request failed:',err);
  zeroAddMessage('JARVIS.AI is temporarily unavailable. Please try again shortly or contact ZERO support. Do not share passwords or OTPs.','bot');
 }finally{
  if(send)send.disabled=false;
  if(input)input.focus();
 }
}
function sendZeroSupport(e){
 e.preventDefault();
 const input=document.getElementById('zeroChatInput');
 const value=input.value.trim();
 if(!value)return;
 input.value='';
 void askJarvis(value);
}
function zeroQuick(topic){void askJarvis(topic)}

// ZERO event delegation: no inline event handlers are required.
document.addEventListener('click',function(event){
 const el=event.target.closest('[data-zero-click]');if(!el)return;const action=el.dataset.zeroClick;
 if(action==='hot-home'||action==='hot-page'){event.preventDefault();go('hot')}
 else if(action==='profile'||action==='profile-page')handleProfileClick();else if(action==='store')go('store');
 else if(action==='category-all')setCategory('all',el);else if(action==='category-mobile')setCategory('mobile',el);else if(action==='category-pc')setCategory('pc',el);
 else if(action.startsWith('game-')){const games={'game-bgmi':'BGMI','game-free-fire':'Free Fire','game-mobile-legends':'Mobile Legends','game-genshin':'Genshin Impact','game-honkai':'Honkai: Star Rail','game-valorant':'Valorant','game-codm':'Call of Duty Mobile','game-roblox':'Roblox'};if(games[action])packageInfo(games[action]);}
 else if(action==='google-sign-in')googleSignIn();else if(action==='google-sign-out')googleSignOut();
 else if(action==='tier-free')membershipAction('FREE');else if(action==='tier-plus')membershipAction('PLUS');else if(action==='tier-vip')membershipAction('VIP');
 else if(action==='path-monthly')switchMembershipPath('monthly');else if(action==='path-loyalty')switchMembershipPath('loyalty');
 else if(action==='membership-manage')notify('Membership management will be enabled after secure account and billing setup.');else if(action==='membership-page')go('membership');
 else if(action==='details-backdrop'){if(event.target===el)closeDetails()}else if(action==='details-close')closeDetails();else if(action==='continue-demo')continueDemo();
 else if(action==='support-toggle')toggleZeroChat();else if(action==='support-close')toggleZeroChat(false);
 else if(action==='quick-order')zeroQuick('Order status');else if(action==='quick-payment')zeroQuick('Payment issue');else if(action==='quick-delay')zeroQuick('Top-up delayed');else if(action==='quick-membership')zeroQuick('Membership');
});
document.addEventListener('input',function(event){if(event.target.matches('[data-zero-input="filter-games"]'))filterGames()});
document.addEventListener('submit',function(event){const form=event.target.closest('[data-zero-submit]');if(!form)return;event.preventDefault();if(form.dataset.zeroSubmit==='legacy-chat')sendChat(event);else if(form.dataset.zeroSubmit==='support-submit')sendZeroSupport(event)});
