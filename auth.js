/* ZERO AUTH CONFIG: replace these two placeholders with your Supabase Project URL and publishable/anon key. Never put a service-role key here. */
const ZERO_SUPABASE_URL = 'https://qqnnmoizoptfuhvmgfvw.supabase.co';
const ZERO_SUPABASE_ANON_KEY = 'sb_publishable_BX3YSAfQNc0Oo2CeVZxg0Q_N9keUFSE';
let zeroSupabase = null;
let zeroAuthReady = false;
let zeroProfileLoadToken = 0;
function setAuthMessage(message){const el=document.getElementById('authMessage');if(el)el.textContent=message;}
function renderZeroUser(user){
 const signedIn=!!user;const loadToken=++zeroProfileLoadToken;loadZeroMembership(user,loadToken);loadZeroOrders(user,loadToken);
 const name=user?.user_metadata?.full_name||user?.user_metadata?.name||user?.email?.split('@')[0]||'Welcome, gamer!';
 const email=user?.email||'';
 const initial=(name.trim()[0]||'Z').toUpperCase();
 const nameEl=document.getElementById('profileName');if(nameEl)nameEl.textContent=signedIn?name:'Welcome, gamer!';
 const statusEl=document.getElementById('profileStatus');if(statusEl)statusEl.textContent=signedIn?'Google account connected':'Guest account · Sign in with Google';
 const initialEl=document.getElementById('profileInitial');if(initialEl)initialEl.textContent=initial;
 const displayEl=document.getElementById('profileDisplayName');if(displayEl)displayEl.value=signedIn?name:'Guest Player';
 const emailEl=document.getElementById('profileEmail');if(emailEl)emailEl.value=email;
 const login=document.getElementById('googleLoginButton');if(login)login.style.display=signedIn?'none':'inline-block';
 const logout=document.getElementById('googleLogoutButton');if(logout)logout.style.display=signedIn?'inline-block':'none';
 const avatar=document.querySelector('.avatar');if(avatar)avatar.setAttribute('aria-label',signedIn?'Open signed-in profile':'Sign in with Google');
}
function formatZeroRupees(value){
 return '₹'+Number(value||0).toLocaleString('en-IN');
}

async function loadZeroMembership(user,loadToken){
 const setText=(id,value)=>{
  const el=document.getElementById(id);
  if(el)el.textContent=value;
 };

 if(!user){
  setText('memberStatus','SIGN IN TO VIEW YOUR MEMBERSHIP');
  setText('memberTier','—');
  setText('memberPoints','—');
  setText('memberSpend','—');
  setText('memberPointsLower','—');
  setText('memberSpendLower','—');
  setText('memberControlText','Sign in to view membership details.');
  return;
 }

 try{
  const {data,error}=await zeroSupabase
   .from('memberships')
   .select('tier,billing_type,status,points,total_spent')
   .eq('user_id',user.id)
   .maybeSingle();

  if(loadToken!==zeroProfileLoadToken)return;
  if(error)throw error;

  if(!data){
   setText('memberStatus','Membership record not found');
   return;
  }

  setText('memberStatus','● '+data.status.toUpperCase());
  setText('memberTier',data.tier);
  setText('memberPoints',Number(data.points||0)+' PTS');
  setText('memberSpend',formatZeroRupees(data.total_spent));
  setText('memberPointsLower',Number(data.points||0));
  setText('memberSpendLower',formatZeroRupees(data.total_spent));
  setText('memberControlText','Your '+data.tier+' membership is '+data.status+'.');
 }catch(err){
  if(loadToken!==zeroProfileLoadToken)return;
  setText('memberStatus','Could not load membership data');
  console.error('ZERO Membership:',err);
 }
}
 async function loadZeroOrders(user,loadToken=zeroProfileLoadToken){
  const list=document.getElementById('orderHistoryList');
  if(!list)return;

  if(!user){
    list.textContent='Sign in to view your orders.';
    return;
  }

  list.textContent='Loading your orders...';

  try{
    const {data,error}=await zeroSupabase
      .from('orders')
      .select('id,game,package_name,amount,status,created_at')
      .eq('user_id',user.id)
      .order('created_at',{ascending:false})
      .limit(25);

    if(loadToken!==zeroProfileLoadToken)return;
    if(error)throw error;

    list.replaceChildren();

    if(!data||data.length===0){
      list.textContent='No orders yet. Your orders will appear here after checkout.';
      return;
    }

    data.forEach(order=>{
      const item=document.createElement('div');
      item.className='order';

      const info=document.createElement('div');
      const title=document.createElement('strong');
      title.textContent=String(order.game||'Game')+' — '+String(order.package_name||'Package');

      const reference=document.createElement('small');
      reference.textContent='Order #'+String(order.id||'').slice(0,8).toUpperCase();

      const date=document.createElement('small');
      const parsedDate=new Date(order.created_at);
      date.textContent=Number.isNaN(parsedDate.getTime())?'Date unavailable':parsedDate.toLocaleString('en-IN');

      info.append(title,reference,date);
      const details=document.createElement('div');
      const amount=document.createElement('strong');
      amount.textContent=formatZeroRupees(order.amount);
      const status=document.createElement('small');
      status.className='pending';
      status.textContent=String(order.status||'pending').toUpperCase();
      details.append(amount,status);
      item.append(info,details);
      list.appendChild(item);
    });
  }catch(err){
    if(loadToken!==zeroProfileLoadToken)return;
    console.error('ZERO Orders:',err);
    list.textContent='Could not load orders. Please try again later.';
  }
 }
async function initZeroAuth(){
 if(!window.supabase?.createClient){setAuthMessage('Could not load the secure sign-in library. Refresh and try again.');return;}
 if(ZERO_SUPABASE_URL.includes('PASTE_')||ZERO_SUPABASE_ANON_KEY.includes('PASTE_')){setAuthMessage('Setup needed: add your Supabase Project URL and publishable/anon key in the code.');return;}
 try{zeroSupabase=window.supabase.createClient(ZERO_SUPABASE_URL,ZERO_SUPABASE_ANON_KEY);zeroAuthReady=true;
  const {data:{session},error}=await zeroSupabase.auth.getSession();if(error)throw error;renderZeroUser(session?.user||null);
  zeroSupabase.auth.onAuthStateChange((_event,session)=>renderZeroUser(session?.user||null));
 }catch(err){console.error('ZERO sign-in setup:',err);setAuthMessage('Sign-in setup could not be completed. Please refresh and try again.');}
}
async function googleSignIn(){
 if(!zeroAuthReady||!zeroSupabase){setAuthMessage('Add your Supabase Project URL and publishable/anon key first.');return;}
 setAuthMessage('Connecting to Google securely…');
 try{const {error}=await zeroSupabase.auth.signInWithOAuth({provider:'google',options:{redirectTo:window.location.origin}});if(error)throw error;}
  catch(err){console.error('ZERO Google sign-in:',err);setAuthMessage('Google sign-in could not be started. Please try again.');}
}
async function googleSignOut(){if(!zeroSupabase)return;try{const {error}=await zeroSupabase.auth.signOut();if(error)throw error;renderZeroUser(null);setAuthMessage('You have signed out.');}catch(err){console.error('ZERO Google sign-out:',err);setAuthMessage('Could not sign out. Please try again.');}}
function handleProfileClick(){go('me');if(!document.getElementById('googleLogoutButton')||document.getElementById('googleLogoutButton').style.display==='none'){setTimeout(()=>{const b=document.getElementById('googleLoginButton');if(b)b.focus();},100);}}
window.googleSignIn=googleSignIn;window.googleSignOut=googleSignOut;window.handleProfileClick=handleProfileClick;
document.addEventListener('DOMContentLoaded',initZeroAuth);
