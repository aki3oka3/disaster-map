
/* Google Maps描画層。既存の店舗ID・GAS処理とは独立。 */
let G, googleLoading=false, googleStarted=false, userMovedMap=false;
function googleNotice(message){document.getElementById('google-status').textContent=message;}
function installGoogleLayer(){
  const pos=p=>Array.isArray(p)?{lat:Number(p[0]),lng:Number(p[1])}:{lat:Number(typeof p.lat==='function'?p.lat():p.lat),lng:Number(typeof p.lng==='function'?p.lng():p.lng)};
  let labelFrame=0;
  const scheduleLabels=()=>{if(!labelFrame)labelFrame=requestAnimationFrame(()=>{labelFrame=0;layoutLabels();});};
  function layoutLabels(){
    if(!map)return;
    const items=[...map.layers].filter(m=>m.el&&m.label);
    items.forEach(m=>m.label.style.visibility='hidden');
    if(map.getZoom()<16)return;
    const area=document.getElementById('map').getBoundingClientRect();
    const pins=items.map(m=>m.el.getBoundingClientRect());
    const used=[];
    const overlap=(a,b)=>a.left<b.right+3&&a.right>b.left-3&&a.top<b.bottom+3&&a.bottom>b.top-3;
    items.sort((a,b)=>(a.options.pane==='osmPane')-(b.options.pane==='osmPane')||a.position.lat-b.position.lat||a.position.lng-b.position.lng);
    for(const m of items){
      for(const side of ['right','left']){
        m.label.style.left=side==='right'?'calc(100% + 4px)':'auto';m.label.style.right=side==='left'?'calc(100% + 4px)':'auto';
        const r=m.label.getBoundingClientRect();
        if(r.left<area.left||r.right>area.right||r.top<area.top||r.bottom>area.bottom)continue;
        if(used.some(b=>overlap(r,b))||pins.some(b=>overlap(r,b)))continue;
        m.label.style.visibility='visible';used.push(r);break;
      }
    }
  }
  const labelStyle=document.createElement('style');
  labelStyle.textContent='#map .gm-style-iw-ch{display:none}#map .gm-style-iw-chr{justify-content:flex-end;height:24px}#map .gm-style-iw-chr button{width:28px!important;height:24px!important;margin:0!important}#map .gm-style-iw-chr button span{margin:0 auto!important}#map .gm-style-iw-d{padding-top:0} .google-store-name{position:absolute;top:50%;transform:translateY(-50%);white-space:nowrap;max-width:180px;overflow:hidden;text-overflow:ellipsis;font:600 12px/18px sans-serif;color:#202124;background:rgba(255,255,255,.94);padding:1px 4px;border-radius:3px;box-shadow:0 1px 3px #0003;pointer-events:none;visibility:hidden}';
  document.head.append(labelStyle);
  class Bounds {
    constructor(b){this.b=b;}
    contains(p){return !!this.b&&this.b.contains(pos(p));}
    pad(r){if(!this.b)return this;const sw=this.b.getSouthWest(),ne=this.b.getNorthEast(),lat=(ne.lat()-sw.lat())*r,lng=(ne.lng()-sw.lng())*r;return new Bounds(new google.maps.LatLngBounds({lat:sw.lat()-lat,lng:sw.lng()-lng},{lat:ne.lat()+lat,lng:ne.lng()+lng}));}
  }
  class MapLayer {
    constructor(id){
      this.layers=new Set();
      this.native=new google.maps.Map(document.getElementById(id),{center:{lat:26.591,lng:127.977},zoom:14,mapTypeControl:false,streetViewControl:false,fullscreenControl:false,gestureHandling:'greedy',clickableIcons:false,zoomControlOptions:{position:google.maps.ControlPosition.LEFT_TOP},styles:[{featureType:'poi',stylers:[{visibility:'off'}]},{featureType:'transit',stylers:[{visibility:'off'}]}]});
      this.info=new google.maps.InfoWindow();
      this.native.addListener('dragstart',()=>userMovedMap=true);
      this.native.addListener('idle',scheduleLabels);this.native.addListener('zoom_changed',scheduleLabels);
      new ResizeObserver(()=>this.invalidateSize()).observe(document.getElementById(id));
    }
    setView(p,z){this.native.setCenter(pos(p));this.native.setZoom(z);return this;}
    getZoom(){return this.native.getZoom();}
    getBounds(){return new Bounds(this.native.getBounds());}
    invalidateSize(){const p=this.native.getCenter();google.maps.event.trigger(this.native,'resize');if(p)this.native.setCenter(p);}
    on(event,handler){this.native.addListener(event==='moveend'?'idle':event,event==='click'?e=>{if(e.latLng)handler({latlng:pos(e.latLng)});}:handler);return this;}
    hasLayer(m){return this.layers.has(m);}
    removeLayer(m){m.remove();return this;}
    eachLayer(f){this.layers.forEach(f);}
    closePopup(){this.info.close();return this;}
  }
  class Marker extends google.maps.OverlayView {
    constructor(p,options={}){super();this.position=pos(p);this.options=options;this.content='';this.owner=null;}
    addTo(owner){if(owner instanceof Group){owner.addLayer(this);return this;}if(this.owner===owner)return this;this.remove();this.owner=owner;owner.layers.add(this);this.setMap(owner.native);return this;}
    remove(){if(this.owner)this.owner.layers.delete(this);this.owner=null;this.setMap(null);return this;}
    getLatLng(){return {...this.position};}
    bindPopup(content){this.content=content;return this;}
    openPopup(){if(this.owner){this.owner.info.setPosition(this.position);this.owner.info.setContent(this.content);this.owner.info.open({map:this.owner.native});}return this;}
    chooseStore(){
      if(!this.owner||!this.options.storeKey){this.openPopup();return;}
      const r=this.el.getBoundingClientRect(),x=(r.left+r.right)/2,y=(r.top+r.bottom)/2;
      const candidates=new Map();
      for(const m of this.owner.layers){
        if(!m.el||!m.options.storeKey)continue;
        const b=m.el.getBoundingClientRect();
        if(Math.hypot((b.left+b.right)/2-x,(b.top+b.bottom)/2-y)>32)continue;
        const old=candidates.get(m.options.storeKey);
        if(!old||m.options.pane!=='osmPane')candidates.set(m.options.storeKey,m);
      }
      if(candidates.size<2){this.openPopup();return;}
      const popupOwner=this.owner;
      const box=document.createElement('div');box.style.cssText='min-width:210px;max-width:280px;max-height:280px;overflow:auto';
      const title=document.createElement('b');title.textContent='この付近の店舗を選んでください';box.append(title);
      for(const m of candidates.values()){
        const btn=document.createElement('button');btn.type='button';btn.className='overlap-store-choice';
        btn.style.cssText='display:block;width:100%;min-height:48px;text-align:left;margin-top:8px;padding:10px;border:1px solid #ddd;border-radius:6px;background:white;color:#222;font-size:14px;white-space:normal';
        const meta=CAT_META[m.options.category];
        btn.textContent=(meta?meta.emoji+' ':'')+(m.content?.querySelector?.('b')?.textContent||'店舗')+(meta?'（'+meta.label+'）':'');
        const content=m.content,position=m.position;
        btn.onclick=e=>{e.stopPropagation();popupOwner.info.setPosition(position);popupOwner.info.setContent(content);popupOwner.info.open({map:popupOwner.native});};box.append(btn);
        const originalAction=content?.querySelector?.('.popup-btn');
        if(originalAction){
          const action=document.createElement('button');action.type='button';action.className='overlap-store-action';
          action.style.cssText='display:block;width:100%;min-height:44px;margin:4px 0 12px;padding:8px;border:1px solid #159447;border-radius:6px;background:#eef9ef;color:#176632;font-size:14px';
          action.textContent=originalAction.textContent;action.onclick=e=>{e.stopPropagation();popupOwner.info.close();originalAction.click();};box.append(action);
        }
      }
      this.owner.info.setPosition(this.position);this.owner.info.setContent(box);this.owner.info.open({map:this.owner.native});
    }
    onAdd(){
      this.el=document.createElement('button');this.el.type='button';this.el.className='google-store-marker';
      this.el.innerHTML=this.options.icon?.html||'';
      this.el.setAttribute('aria-label',typeof this.content==='string'?'店舗・報告の詳細':this.content.querySelector('b')?.textContent||'店舗・報告の詳細');
      const name=this.content?.querySelector?.('b')?.textContent;
      if(name){this.label=document.createElement('span');this.label.className='google-store-name';this.label.textContent=name;this.el.append(this.label);this.el.title=name;}
      this.el.style.zIndex=this.options.pane==='osmPane'?'1':'10';
      this.el.onclick=e=>{e.stopPropagation();this.chooseStore();};
      google.maps.OverlayView.preventMapHitsAndGesturesFrom(this.el);
      this.getPanes().overlayMouseTarget.appendChild(this.el);
    }
    draw(){const p=this.getProjection().fromLatLngToDivPixel(new google.maps.LatLng(this.position));if(p&&this.el){this.el.style.left=p.x+'px';this.el.style.top=p.y+'px';scheduleLabels();}}
    onRemove(){this.el?.remove();this.label=null;scheduleLabels();}
  }
  class Group {
    constructor(){this.markers=new Set();this.owner=null;}
    addTo(owner){this.owner=owner;this.markers.forEach(m=>m.addTo(owner));return this;}
    addLayer(m){this.markers.add(m);if(this.owner)m.addTo(this.owner);return this;}
    clearLayers(){this.markers.forEach(m=>m.remove());this.markers.clear();return this;}
    eachLayer(f){this.markers.forEach(f);}
  }
  G={map:id=>new MapLayer(id),marker:(p,o)=>new Marker(p,o),Marker,divIcon:o=>o,layerGroup:()=>new Group(),popup:()=>({setLatLng(p){this.p=pos(p);return this;},setContent(c){this.c=c;return this;},openOn(m){m.info.setPosition(this.p);m.info.setContent(this.c);m.info.open({map:m.native});return this;}})};
}
function loadDisasterGoogleMaps(key){
  if(googleLoading||googleStarted)return;
  key=(key||document.getElementById('google-key').value).trim();
  if(!key){googleNotice('確認用APIキーを入力してください。公開用はmaps-config.jsで設定します。');return;}
  googleLoading=true;document.getElementById('google-load').disabled=true;
  googleNotice('Googleマップを読み込んでいます…');
  const failure=()=>{googleNotice('Googleマップを読み込めません。キーのウェブサイト制限・Maps JavaScript API・通信を確認して再読み込みしてください。');document.getElementById('google-setup').hidden=false;};
  window.gm_authFailure=failure;
  window.initDisasterGoogleMap=async()=>{
    try{await google.maps.importLibrary('maps');installGoogleLayer();googleNotice('Googleマップ版：色付きのピンは利用者からの営業状況の報告です。');startDisasterMap();googleStarted=true;document.getElementById('google-setup').hidden=true;}
    catch(e){failure();}
  };
  const script=document.createElement('script');script.async=true;script.onerror=failure;
  script.src='https://maps.googleapis.com/maps/api/js?'+new URLSearchParams({key,loading:'async',callback:'initDisasterGoogleMap',v:'weekly',language:'ja',region:'JP'});
  document.head.appendChild(script);
}

const SHEET_URL = String(window.DISASTER_MAP_CONFIG?.gasUrl||'').trim();

let selectedStatus = null;
let map, markers = [], tempMarker = null;
let tapLat = null, tapLng = null;
let myNickname = '';
let editingId = null; // 更新中の報告ID（新規はnull）

// ユーザー入力をHTMLに埋め込む前のエスケープ（XSS対策）
function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
    .replace(/"/g,'&quot;').replace(/'/g,'&#39;');
}
// statusは既知の3値のみ許可（class名等に使うため）
function safeStatus(s) {
  return ['open','limited','closed'].includes(s) ? s : 'closed';
}

// ── 端末ID（削除の本人確認用。サーバーに送るだけで画面には出さない）──
function getDeviceId(){let id=localStorage.getItem('disaster_google_device_id');if(!id){id=crypto.randomUUID()+crypto.randomUUID();localStorage.setItem('disaster_google_device_id',id);}return id;}

// ── 独自確認ダイアログ（iOSのconfirm不動作対策・全アプリ共通方式）──
function askConfirm(msg, okLabel) {
  return new Promise(function(resolve){
    document.getElementById('confirm-msg').textContent = msg;
    document.getElementById('confirm-ok').textContent = okLabel || '実行する';
    document.getElementById('confirm-overlay').style.display = 'flex';
    document.getElementById('confirm-ok').onclick = function(){ document.getElementById('confirm-overlay').style.display='none'; resolve(true); };
    document.getElementById('confirm-cancel').onclick = function(){ document.getElementById('confirm-overlay').style.display='none'; resolve(false); };
  });
}

// ── 削除マーク（もう存在しない店）──
let removedOsmIds = new Set();
function rebuildRemovedOsmIds() {
  removedOsmIds = new Set();
  allReports.forEach(function(d){
    if(d.status === 'removed' && d.placeId) removedOsmIds.add(String(d.placeId));
  });
}
// 店舗名を編集可能にする（✏️ 名称変更ボタン）
let nameEditTemp = false; // 名称変更ボタン経由の一時編集モード
function enableNameEdit() {
  const inp = document.getElementById('store-name');
  inp.readOnly = false;
  inp.style.background = '#fff';
  inp.focus();
  inp.select();
  document.getElementById('store-rename-btn').style.display = 'none';
  nameEditTemp = true;
  showToast('✏️ 名前を直して、そのまま報告してください');
}
// 編集を終えて他の欄に移ったら、表示モードに戻して名称変更ボタンを復活
document.addEventListener('DOMContentLoaded', function(){
  document.getElementById('store-name').addEventListener('blur', function(){
    if(!nameEditTemp) return;
    nameEditTemp = false;
    const inp = document.getElementById('store-name');
    // 空白のまま確定しようとしたら元の名前に戻す
    if(!inp.value.trim()) {
      inp.value = document.getElementById('original-store-name').value;
      showToast('店舗名は空にできないため、元の名前に戻しました');
    }
    setNameReadonly(true);
  });
});
// 店舗名欄を「表示モード」（readonly）にする
function setNameReadonly(ro) {
  const inp = document.getElementById('store-name');
  inp.readOnly = ro;
  inp.style.background = ro ? '#f5f5f2' : '#fff';
  document.getElementById('store-rename-btn').style.display = ro && !document.getElementById('place-id').value ? 'block' : 'none';
}
// 報告パネルからの削除（店舗名横の🗑️ボタン）
// OSM店舗＝店ごと削除（removed）／手動追加の報告＝自分の報告の取り消し
async function removeCurrentStore() {
  const placeId = document.getElementById('place-id').value.trim();
  if(placeId) {
    const nm = document.getElementById('store-name').value.trim()
      || document.getElementById('original-store-name').value.trim();
    const s = osmStores[placeId] || {
      id: placeId, name: nm,
      cat: document.getElementById('report-category').value,
      lat: tapLat, lng: tapLng
    };
    const done = await removeOsmStore(s);
    if(done) cancelPin();
  } else if(editingId) {
    const d = allReports.find(r => String(r.id) === String(editingId));
    if(!d) return;
    if(!isMyPost(d.id)) { showToast('⚠️ 自分が登録した情報のみ削除できます'); return; }
    const ok = await askConfirm('「' + d.storeName + '」の情報を削除しますか？', '削除する');
    if(!ok) return;
    deleteReport(d);
    cancelPin();
  }
}
async function removeOsmStore(s) {
  const nm = resolveOsmName(s);
  const ok = await askConfirm('「' + nm + '」を地図から削除しますか？\n（閉店・実在しないお店の場合）\n※みんなの画面からも消えます', '削除する');
  if(!ok) return false;
  const rName = localStorage.getItem('disaster_google_nickname') || '';
  if(!rName) { document.getElementById('nickname-modal').style.display='flex'; return false; }
  // 楽観的更新：先に画面から消す
  removedOsmIds.add(String(s.id));
  map.closePopup();
  renderOsmStores();
  showToast('🗑️ 削除しました');
  try {
    await apiCall({
      action: 'post',
      id: '',
      placeId: s.id,
      timestamp: new Date().toLocaleString('ja-JP'),
      storeName: nm,
      originalStoreName: nm,
      status: 'removed',
      comment: '店舗削除（閉店・実在しない）',
      category: s.cat || '',
      reporterName: rName,
      deviceId: getDeviceId(),
      lat: s.lat, lng: s.lng
    });
  } catch(e) {
    removedOsmIds.delete(String(s.id));renderOsmStores();
    showToast('⚠️ サーバーへの記録に失敗しました。店舗表示を戻しました');return false;
  }
  return true;
}

// ── GAS通信（HTTPエラー・サーバーのエラー応答を検知して例外にする）──
const pendingRequests=new Map();
async function apiCall(params={}){
  if(!/^https:\/\/script.google.com\/macros\/s\/[^/]+\/exec$/.test(SHEET_URL))throw Error('新しいGASのURLをmaps-config.jsに設定してください');
  const write=!['list','chains'].includes(params.action||'list');let options={},url=SHEET_URL;
  if(write){
    const p={...params};delete p.timestamp;
    p.deviceId=getDeviceId();
    if(p.action==='post'){
      p.category=p.category||'oth';
      if(!editingId)p.id='';
      if(p.placeId){delete p.lat;delete p.lng;delete p.storeName;delete p.originalStoreName;}
    }
    const fingerprint=JSON.stringify(p);
    if(!pendingRequests.has(fingerprint))pendingRequests.set(fingerprint,crypto.randomUUID());
    p.requestId=pendingRequests.get(fingerprint);
    options={method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},body:JSON.stringify(p)};
    options._fingerprint=fingerprint;
  }else url+='?action='+(params.action||'list');
  const fp=options._fingerprint;delete options._fingerprint;
  const response=await fetch(url,{...options,signal:AbortSignal.timeout(25000)});
  if(!response.ok)throw Error('通信エラー '+response.status);
  const data=await response.json();if(!data.ok)throw Error(data.error||'保存できませんでした');
  if(write)pendingRequests.delete(fp);
  return data;
}

// ── ニックネーム管理 ──
function saveNickname() {
  const val = document.getElementById('nickname-input').value.trim();
  if(!val) { alert('ニックネームを入力してください'); return; }
  myNickname = val;
  localStorage.setItem('disaster_google_nickname', val);
  document.getElementById('nickname-modal').style.display = 'none';
  document.getElementById('reporter-name').value = val;
}
function resetNickname() {
  localStorage.removeItem('disaster_google_nickname');
  myNickname = '';
  document.getElementById('reporter-name').value = '';
  document.getElementById('nickname-input').value = '';
  document.getElementById('nickname-modal').style.display = 'flex';
}

// ── 自分の投稿管理（localStorage・報告ID単位）──
function saveMyPost(id) {
  if(!id) return;
  const posts = JSON.parse(localStorage.getItem('my_post_ids') || '[]');
  if(!posts.includes(id)) posts.push(id);
  localStorage.setItem('my_post_ids', JSON.stringify(posts));
}
function removeMyPost(id) {
  const posts = JSON.parse(localStorage.getItem('my_post_ids') || '[]');
  localStorage.setItem('my_post_ids', JSON.stringify(posts.filter(p => p !== id)));
}
function isMyPost(id) {
  if(!id) return false;
  const posts = JSON.parse(localStorage.getItem('my_post_ids') || '[]');
  return posts.includes(id);
}

// ── ステータス ──
function selectStatus(s) {
  selectedStatus = s;
  ['open','limited','closed'].forEach(t => {
    document.getElementById('btn-'+t).className = 'status-btn' + (t===s ? ' active-'+t : '');
  });
}
// 状況の言葉：病院カテゴリは「診療」の言葉に切り替える（データ上は同じ open/limited/closed）
function statusWord(s, cat) {
  const hosp = (cat === 'hosp');
  if(s==='open') return hosp ? '診療中' : '営業中';
  if(s==='limited') return hosp ? '時間短縮・一部診療' : '時短/品薄';
  return hosp ? '休診' : '閉店';
}
function getStatusLabel(s, cat) {
  if(s==='open') return '<span class="tag-open">🟢 '+statusWord(s,cat)+'</span>';
  if(s==='limited') return '<span class="tag-limited">🟡 '+statusWord(s,cat)+'</span>';
  return '<span class="tag-closed">🔴 '+statusWord(s,cat)+'</span>';
}
// 報告パネルの状況ボタンの文言をカテゴリに合わせて更新
function updateStatusButtonLabels() {
  const cat = document.getElementById('report-category').value;
  document.getElementById('btn-open').textContent = '🟢 ' + statusWord('open', cat);
  document.getElementById('btn-limited').textContent = '🟡 ' + statusWord('limited', cat);
  document.getElementById('btn-closed').textContent = '🔴 ' + statusWord('closed', cat);
}
function getMarkerColor(s) {
  if(s==='open') return '#27ae60';
  if(s==='limited') return '#f39c12';
  return '#e74c3c';
}

// ── 日時フォーマット ──
function formatDate(ts) {
  if(!ts) return '';
  if(String(ts).includes('T')) {
    const d = new Date(ts);
    return d.getFullYear()+'年'+(d.getMonth()+1)+'月'+d.getDate()+'日 '+String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0');
  }
  const m = String(ts).match(/(\d+)\/(\d+)\/(\d+)\s+(\d+):(\d+)/);
  if(m) return m[1]+'年'+m[2]+'月'+m[3]+'日 '+m[4]+':'+m[5];
  return ts;
}

// ── トースト ──
function showToast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.style.display = 'block';
  setTimeout(() => { t.style.display = 'none'; }, 3000);
}

// ── 現在地 ──
let locationRequest=0;
function locateMe(automatic=false){
  if(!map)return;
  const request=++locationRequest;
  const fallback=message=>{
    if(request!==locationRequest)return;
    googleNotice(message+'。地図を動かして店舗を検索できます。');
    if(automatic&&placeSearchVersion===0)fetchOsmStores();
  };
  if(!navigator.geolocation){fallback('位置情報が使えません');return;}
  googleNotice('現在地を確認中…');
  navigator.geolocation.getCurrentPosition(result=>{
    if(request!==locationRequest)return;
    const lat=result.coords.latitude,lng=result.coords.longitude;
    if(!automatic||(!userMovedMap&&!document.body.classList.contains('reporting'))){
      map.setView([lat,lng],16);fetchOsmStores();
    }else if(placeSearchVersion===0)fetchOsmStores();
    if(window._locateMarker)map.removeLayer(window._locateMarker);
    const icon=G.divIcon({html:'<div style="width:16px;height:16px;border-radius:50%;background:#4285f4;border:3px solid white"></div>'});
    window._locateMarker=G.marker([lat,lng],{icon}).addTo(map).bindPopup('🔵 現在地');
    googleNotice('現在地を取得しました。青い点が現在地です。');
  },e=>fallback(({1:'位置情報の利用が拒否されています',2:'現在地を特定できません',3:'現在地取得がタイムアウトしました'})[e.code]||'現在地を取得できません'),{enableHighAccuracy:true,timeout:10000,maximumAge:30000});
}

// ── キャンセル ──
function cancelPin() {
  nameEditTemp = false;
  document.getElementById('store-del-btn').style.display = 'none';
  document.getElementById('store-rename-btn').style.display = 'none';
  const _sn = document.getElementById('store-name');
  _sn.readOnly = false; _sn.style.background = '#fff';
  if(tempMarker) { map.removeLayer(tempMarker); tempMarker = null; }
  tapLat = null; tapLng = null;
  editingId = null;
  selectedStatus = null;
  ['open','limited','closed'].forEach(t => { document.getElementById('btn-'+t).className = 'status-btn'; });
  document.getElementById('store-name').value = '';
  document.getElementById('original-store-name').value = '';
  document.getElementById('place-id').value = '';
  document.getElementById('comment').value = '';
  document.getElementById('report-category').value = '';
  document.getElementById('panel').style.display = 'none';
  document.getElementById('map-hint').textContent = '📍 報告したい場所を地図上でタップしてください';
  exitReportLayout();
}

// ── 報告中レイアウト（上=地図／下=入力欄）の出入り ──
function enterReportLayout() {
  window.scrollTo(0, 0);
  document.body.classList.add('reporting');
  const p = document.getElementById('panel');
  if(p) p.scrollTop = 0;
  setTimeout(function(){ map.invalidateSize(); }, 220);
}
function exitReportLayout() {
  document.body.classList.remove('reporting');
  setTimeout(function(){ map.invalidateSize(); }, 220);
}

// ── 更新フォームを開く ──
function openUpdateForm(d) {
  userMovedMap=true;
  document.getElementById('store-del-btn').style.display = 'block';
  setNameReadonly(true);
  editingId = d.id || null;
  tapLat = d.lat; tapLng = d.lng;
  const position=reportPosition(d);if(position){tapLat=position.lat;tapLng=position.lng;}
  const dispName = reportDisplayName(d);
  document.getElementById('store-name').value = dispName;
  document.getElementById('original-store-name').value = d.storeName || dispName;
  document.getElementById('place-id').value = d.placeId || '';
  if(d.placeId)document.getElementById('store-rename-btn').style.display='none';
  document.getElementById('comment').value = d.comment || '';
  document.getElementById('report-category').value = (d.category && CAT_META[d.category]) ? d.category : 'oth';
  updateStatusButtonLabels();
  selectStatus(safeStatus(d.status));
  document.getElementById('panel').style.display = 'block';
  document.getElementById('pin-coords').textContent = '更新中：' + d.storeName;
  document.getElementById('map-hint').textContent = '✏️ 下のフォームで情報を更新してください';
  enterReportLayout();
  map.closePopup();
}

// ── 削除（呼び出しはパネル内の🗑️ボタン＝removeCurrentStore経由）──
async function deleteReport(d) {
  try {
    await apiCall({
      action: 'delete',
      id: d.id || '',
      storeName: d.storeName,
      reporterName: myNickname,
      deviceId: getDeviceId()
    });
    removeMyPost(d.id);
    showToast('🗑️ 削除しました');
    setTimeout(loadData, 1000);
  } catch(e) {
    showToast('⚠️ ' + (e.message || '削除できませんでした。通信状況を確認してください'));
  }
}

// ── マーカー作成 ──
// ポップアップはDOMで組み立て、ボタンはイベントリスナーで紐付ける
// （文字列連結のonclickは引用符やタグの混入に弱いため使わない）
// 報告ピンを表示してよいか（未分類・その他は常に表示、4カテゴリは選択中のみ）
function reportVisible(cat) {
  // カテゴリ未設定・不明は「その他」として扱う（「その他」チップでON/OFFできる）
  const k = (cat && CAT_META[cat]) ? cat : 'oth';
  return selectedCats.has(k);
}
// カテゴリのON/OFFに応じて報告ピンの表示を切替（データは消さず、表示だけ）
function applyReportFilter() {
  markers.forEach(m => {
    if(reportVisible(m._reportCat)) { if(!map.hasLayer(m)) m.addTo(map); }
    else { if(map.hasLayer(m)) m.remove(); }
  });
}

// 報告の日時を解析（"2026/6/26 10:27:30" 形式に対応）
function parseReportDate(ts) {
  if(!ts) return null;
  const d = new Date(String(ts).replace(/-/g, '/'));
  return isNaN(d.getTime()) ? null : d;
}
// 3日以上前の報告は「古い情報」として隠す（データは消さず表示のみ）
const STALE_MS = 3 * 24 * 60 * 60 * 1000;
function isStale(ts) {
  const d = parseReportDate(ts);
  if(!d) return false; // 解析できなければ隠さない（安全側）
  return (Date.now() - d.getTime()) > STALE_MS;
}

// ── 店舗名の解決（正確さの順）──
// 1) name_overrides.js（地図で確認して手直しした名前）
// 2) その店(placeId)への最新の報告で入力された名前
// 3) okinawa_stores.js の素の名前
// 4) カテゴリ名
let reportNameByOsm = {}; // placeId -> 最新の報告店舗名（loadDataで構築）
function normSearchPlaceholder(){}

function normSearch(s){
  return String(s||"").toLowerCase()
    .replace(/[Ａ-Ｚａ-ｚ０-９]/g,function(ch){return String.fromCharCode(ch.charCodeAt(0)-0xFEE0);})
    .replace(/[ァ-ヶ]/g,function(ch){return String.fromCharCode(ch.charCodeAt(0)-0x60);})
    .replace(/[\s\u3000]/g,"");
}
function searchStores(q){return Object.values(osmStores).filter(s=>normSearch(s.name).includes(normSearch(q))).map(s=>({...s}));}

function hideSearchResults(){document.getElementById("search-results").style.display="none";}
function renderSearchResults(list,qRaw){
  const box=document.getElementById("search-results");
  if(!qRaw){box.style.display="none";return;}
  if(!list.length){
    box.innerHTML='<div class="sr-none">見つかりませんでした。<br>未報告のお店は、その地域に地図を動かして拡大すると出てくることがあります。</div>';
    box.style.display="block";return;
  }
  box.innerHTML="";
  list.forEach(function(r){
    const el=document.createElement("div");
    el.className="sr-item";
    const dotStyle=r.status?("background:"+getMarkerColor(r.status)+";border-color:"+getMarkerColor(r.status)):"";
    const _cm=CAT_META[r.cat]||CAT_META.oth;
    const catLabel=_cm.emoji+" "+_cm.label;
    el.innerHTML='<span class="sr-dot" style="'+dotStyle+'"></span><span class="sr-name">'+esc(r.name)+'</span><span class="sr-cat">'+catLabel+(r.status?"・"+getStatusLabel(r.status, r.cat).replace(/<[^>]*>/g,""):"")+'</span>';
    el.onclick=function(){gotoSearchResult(r);};
    box.appendChild(el);
  });
  box.style.display="block";
}
function gotoSearchResult(r){
  if(!map)return;
  userMovedMap=true;
  hideSearchResults();
  const si=document.getElementById("store-search");
  si.blur();
  map.setView([r.lat,r.lng],17,{animate:true});
  // 描画完了を待ってから該当ピンのポップアップを開く
  setTimeout(function(){
    let found=null;
    function near(l){const p=l.getLatLng();return Math.abs(p.lat-r.lat)<1e-6&&Math.abs(p.lng-r.lng)<1e-6;}
    map.eachLayer(function(l){if(!found&&l instanceof G.Marker&&near(l))found=l;});
    if(!found&&typeof osmLayer!=="undefined"&&osmLayer)osmLayer.eachLayer(function(l){if(!found&&l instanceof G.Marker&&near(l))found=l;});
    if(found)found.openPopup();
    else G.popup({minWidth:0}).setLatLng([r.lat,r.lng]).setContent("<b>"+esc(r.name)+"</b>").openOn(map);
  },900);
}
function clearSearch(){
  const si=document.getElementById("store-search");
  si.value="";
  document.getElementById("search-clear").style.display="none";
  hideSearchResults();
  si.focus();
}
document.getElementById('store-search').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();searchGoogleStores(true);}});
function createMarker(d) {
  if(d.status === 'removed') return; // 店舗削除マークはピンを立てない
  if(d.placeId && removedOsmIds.has(String(d.placeId))) return; // 削除済み店舗の旧報告も出さない
  if(!d.lat || !d.lng) return;
  if(isStale(d.timestamp)) return; // 3日以上前は地図に出さない
  const st = safeStatus(d.status);
  const icon = G.divIcon({
    html: '<div style="width:16px;height:16px;border-radius:50%;background:'+getMarkerColor(st)+';border:2px solid white;box-shadow:0 1px 4px rgba(0,0,0,0.4);"></div>',
    className: '', iconAnchor:[10,10], popupAnchor:[0,-10]
  });
  const m = G.marker([parseFloat(d.lat), parseFloat(d.lng)], {icon, storeKey:d.placeId||d.id, category:d.category});
  m._reportCat = (d.category || '').trim(); // Sheetのカテゴリ列（無ければ空＝常に表示）
  const div = document.createElement('div');
  div.innerHTML =
    '<b style="font-size:13px;">'+esc(reportDisplayName(d))+'</b><br>' +
    getStatusLabel(st, d.category)+'<br>' +
    (d.comment ? '<span style="font-size:12px;">'+esc(d.comment)+'</span><br>' : '') +
    '<span style="font-size:12px;color:#555;display:block;margin-top:4px;">🔄 更新：'+esc(formatDate(d.timestamp))+'</span>';
  const upd = document.createElement('button');
  upd.className = 'popup-btn popup-btn-update';
  upd.textContent = '✏️ この情報を更新する';
  upd.onclick = () => openUpdateForm(d);
  div.appendChild(upd);
  if(d.placeId && osmStores[d.placeId])addPlaceAttribution(div,osmStores[d.placeId]);
  m.bindPopup(div);
  markers.push(m);
  if(reportVisible(m._reportCat)) m.addTo(map);
}

// ── リスト描画（表示中の地図範囲内 ＆ 1週間以内のみ）──
let allReports = [];
function renderList(data) {
  if(!map)return;
  if(data) { allReports = data; rebuildRemovedOsmIds(); } // 新規取得時はキャッシュを更新
  const c = document.getElementById('items-container');
  const bounds = map.getBounds();
  const fresh = allReports.map(d=>{const p=reportPosition(d);return p?{...d,lat:p.lat,lng:p.lng}:d;}).filter(d =>
    d.status !== 'removed' &&
    !isStale(d.timestamp) &&
    d.lat != null && d.lng != null &&
    bounds.contains([parseFloat(d.lat), parseFloat(d.lng)]) &&
    reportVisible(d.category)   // 選択中カテゴリのみ（ピンと一覧を連動）
  );
  // 新しい報告が上（まちのいまと同じ基準）
  fresh.sort((a, b) => {
    const da = parseReportDate(a.timestamp), db = parseReportDate(b.timestamp);
    return (db ? db.getTime() : 0) - (da ? da.getTime() : 0);
  });
  if(fresh.length === 0) {
    c.innerHTML = '<div style="text-align:center;color:#aaa;font-size:13px;padding:20px;">この範囲に報告はありません<br><span style="font-size:11px;">地図を動かすと切り替わります</span></div>';
    return;
  }
  c.innerHTML = '';
  fresh.forEach(d => {
    const st = safeStatus(d.status);
    const item = document.createElement('div');
    item.className = 'store-item ' + st;
    item.innerHTML =
      '<div class="store-info">' +
        '<div class="store-name">'+esc(reportDisplayName(d))+'</div>' +
        '<div class="store-time">'+(d.comment ? esc(d.comment)+' · ' : '')+esc(formatDate(d.timestamp))+'</div>' +
      '</div>' +
      '<div class="store-right">' + getStatusLabel(st, d.category) + '</div>';
    const right = item.querySelector('.store-right');
    // 地図でその店へ寄るボタン
    const go = document.createElement('button');
    go.className = 'upd-btn';
    go.textContent = '地図';
    go.onclick = () => { map.setView([parseFloat(d.lat), parseFloat(d.lng)], 17, {animate:true}); window.scrollTo({top:0, behavior:'smooth'}); };
    right.appendChild(go);
    // 更新ボタン（誰でも更新可）
    const upd = document.createElement('button');
    upd.className = 'upd-btn';
    upd.textContent = '更新';
    upd.onclick = () => { openUpdateForm(d); };
    right.appendChild(upd);
    c.appendChild(item);
  });
}

// ── データ読み込み ──
let loadingReports=false;
async function loadData(){
 if(loadingReports||!map)return;loadingReports=true;
 try{const data=await apiCall({action:'list'});if(!Array.isArray(data.reports))throw Error('報告データの形式が違います');
 allReports=data.reports;rebuildRemovedOsmIds();redrawReports();renderOsmStores();
 document.getElementById('report-sync').textContent='報告の最終取得：'+new Date().toLocaleTimeString('ja-JP');
 await hydrateReports();
 }catch(e){document.getElementById('report-sync').textContent='報告を取得できません：'+e.message+'（既存の表示は保持）';}
 finally{loadingReports=false;}
}

// ── 送信 ──
async function submitReport() {
  const name = document.getElementById('store-name').value.trim();
  const rName = document.getElementById('reporter-name').value.trim();
  const comment = document.getElementById('comment').value.trim();
  if(!name) { showToast('⚠️ 店舗名を入力してください'); return; }
  if(!selectedStatus) { showToast('⚠️ 状況を選択してください'); return; }
  if(!rName) { showToast('⚠️ ニックネームを入力してください'); return; }
  const btn = document.getElementById('submit-btn');
  btn.textContent = '送信中...'; btn.disabled = true;
  try {
    const originalName = document.getElementById('original-store-name').value.trim();
    const placeId = document.getElementById('place-id').value.trim();
    // ID方針：更新=既存ID／OSM店舗の新規=空（GASがplaceIdで既存を探し更新or発行）／空き地の新規=新ID
    let id;
    if(editingId) id = editingId;
    else if(placeId) id = '';
    else id = 'store_' + Date.now() + '_' + Math.floor(Math.random()*10000);
    const result = await apiCall({
      action: 'post',
      id: id,
      placeId: placeId,
      timestamp: new Date().toLocaleString('ja-JP'),
      storeName: name,
      originalStoreName: originalName || name,
      status: selectedStatus,
      comment: comment,
      category: document.getElementById('report-category').value,
      reporterName: rName,
      deviceId: getDeviceId(),
      lat: tapLat || '',
      lng: tapLng || ''
    });
    // ここに来るのはサーバーに保存できたことを確認できた場合のみ
    saveMyPost((result && result.id) ? result.id : id);
    showToast('✅ 送信しました！ありがとうございます');
    cancelPin();
    setTimeout(loadData, 1000);
  } catch(e) {
    // 失敗時は入力内容を消さずに残し、再送信できるようにする
    showToast('⚠️ ' + (e.message || '送信できませんでした。通信状況を確認して、もう一度お試しください'));
  } finally {
    btn.textContent = '📤 送信する'; btn.disabled = false;
  }
}

// ════════════════════════════════════════════════════════════
//  OSM店舗レイヤー（B案：表示範囲だけ動的取得＋4カテゴリ切替）
//  ・報告ピン（GAS）とは別レイヤー。報告ピンより下のpaneに薄く表示。
//  ・チェーンの brand も保持 → 将来の「チェーン一括ステータス」用の地ならし。
// ════════════════════════════════════════════════════════════

const OSM_MIN_ZOOM = 12; // これ未満のズームでは取得しない（広域での過負荷防止）
const CAT_META = {
  conv:  { label:'コンビニ',       emoji:'🏪', color:'#8e44ad' },
  super: { label:'スーパー',        emoji:'🛒', color:'#2980b9' },
  drug:  { label:'ドラッグ/薬局',   emoji:'💊', color:'#00897b' },
  hosp:  { label:'病院',           emoji:'🏥', color:'#3949ab' },
  fuel:  { label:'ガソリン',        emoji:'⛽', color:'#6d4c41' },
  laundry:{ label:'ランドリー',     emoji:'🧺', color:'#00acc1' },
  home:  { label:'ホームセンター',  emoji:'🔨', color:'#e91e63' },
  hyaku: { label:'100均',          emoji:'🪙', color:'#fb8c00' },
  oth:   { label:'その他',         emoji:'📌', color:'#7a8794' }
};
let osmLayer = null;
let osmStores = {};             // id -> {id,cat,lat,lng,name,brand}（取得済みを蓄積）
let selectedCats = new Set(['conv','super','drug','hosp','fuel','laundry','home','hyaku','oth']);   // 表示中カテゴリ（起動時すべてオン）
let osmFetchedKeys = new Set(); // 取得済みエリア（重複取得の抑制）
let osmAbort = null;
let osmTimer = null;
let osmFetchedCount = 0; // 直近の取得で返ってきた生の要素数（診断用）

function osmCategorize(t) {
  if(!t) return null;
  if(t.shop==='convenience') return 'conv';
  if(t.shop==='supermarket') return 'super';
  if(t.shop==='chemist'||t.shop==='pharmacy'||t.amenity==='pharmacy'||t.healthcare==='pharmacy') return 'drug';
  if(t.amenity==='hospital'||t.amenity==='clinic'||t.amenity==='doctors'||t.healthcare==='hospital'||t.healthcare==='clinic') return 'hosp';
  if(t.shop==='doityourself'||t.shop==='hardware'||t.shop==='trade') return 'home';
  return null;
}

function osmSetHint(msg) {
  const el = document.getElementById('osm-hint');
  if(el) el.textContent = searchStatus || msg;
}

// カテゴリチップのON/OFF
const ALL_CATS = Object.keys(CAT_META);
let allMode = true;  // 「すべて」表示中か
function paintChips() {
  const allEl = document.getElementById('chip-all');
  if(allEl) {
    allEl.style.background = allMode ? '#333' : '#fff';
    allEl.style.borderColor = allMode ? '#333' : '#ddd';
    allEl.style.color = allMode ? '#fff' : '#666';
  }
  document.querySelectorAll('.cat-chip[data-cat]').forEach(function(el) {
    const cat = el.getAttribute('data-cat');
    if(!CAT_META[cat]) return;
    const on = selectedCats.has(cat);
    el.style.background = on ? CAT_META[cat].color : '#fff';
    el.style.borderColor = on ? CAT_META[cat].color : '#ddd';
    el.style.color = on ? '#fff' : '#666';
  });
}
function selectAllCats() {
  allMode = true;
  selectedCats = new Set(ALL_CATS);
  paintChips();
  map?.closePopup();
  renderOsmStores();
  applyReportFilter();
  renderList();
}
function toggleCat(cat, el) {
  if(allMode) {
    // 全表示中に個別タップ → そのカテゴリだけ表示（1タップ絞り込み）
    allMode = false;
    selectedCats = new Set([cat]);
  } else if(selectedCats.has(cat)) {
    selectedCats.delete(cat);
    if(selectedCats.size === 0) { allMode = false; }  // 全部消えたら「すべて」に戻る
  } else {
    selectedCats.add(cat);
    if(selectedCats.size === ALL_CATS.length) allMode = true;  // 全部選んだ＝すべて
  }
  paintChips();
  map?.closePopup();
  renderOsmStores();
  applyReportFilter();
  renderList();
}

function searchHint(message){searchStatus=message;osmSetHint(message);}
/* Googleから取得した店舗情報はこのページのメモリ内のみで利用する。 */
const PLACE_FIELDS=['id','displayName','location','formattedAddress','types','googleMapsURI','attributions'];
const PLACE_TYPES={conv:['convenience_store'],super:['supermarket','grocery_store'],drug:['pharmacy','drugstore'],hosp:['hospital','doctor','dentist'],fuel:['gas_station'],laundry:['laundry'],home:['home_improvement_store','hardware_store'],hyaku:[],oth:[]};
let searchStatus="",placeSearchVersion=0,placeSearchResults=new Set(),placeDetailsPending=new Map(),reportResolutionLimit=30;
function inferCategory(p,fallback='oth'){
  const types=p.types||[],name=p.displayName||'';
  if(/ダイソー|セリア|キャンドゥ|100円|100均/.test(name))return 'hyaku';
  for(const k of ['conv','super','drug','hosp','fuel','laundry','home'])if(PLACE_TYPES[k].some(t=>types.includes(t)))return k;
  return fallback;
}
function rememberPlace(p,fallback){
  if(!p.id||!p.location)return null;
  const lat=p.location.lat(),lng=p.location.lng();
  if(lat<20||lat>30||lng<122||lng>132)return null;
  const s={id:p.id,lat,lng,name:p.displayName||'名称未取得',cat:inferCategory(p,fallback),brand:'',address:p.formattedAddress||'',url:p.googleMapsURI||'',attributions:p.attributions||[]};
  osmStores[s.id]=s;return s;
}
async function resolvePlace(id){
  if(osmStores[id])return osmStores[id];
  if(placeDetailsPending.has(id))return placeDetailsPending.get(id);
  const pending=(async()=>{const {Place}=await google.maps.importLibrary('places');const p=new Place({id});await p.fetchFields({fields:PLACE_FIELDS});return rememberPlace(p);})();
  placeDetailsPending.set(id,pending);
  try{return await pending;}finally{placeDetailsPending.delete(id);}
}
async function fetchOsmStores(){return searchGoogleStores(false);}
const activeStoreSearches=new Map();
function searchGoogleStores(textSearch=false){
  if(!map)return Promise.resolve();
  const c=map.native.getCenter();
  const key=JSON.stringify([textSearch,document.getElementById('store-search').value.trim(),[...selectedCats].sort(),c.lat(),c.lng()]);
  if(activeStoreSearches.has(key))return activeStoreSearches.get(key);
  const pending=runStoreSearch(textSearch).finally(()=>activeStoreSearches.delete(key));
  activeStoreSearches.set(key,pending);return pending;
}
async function runStoreSearch(textSearch=false){
  if(!map)return;
  const token=++placeSearchVersion,query=document.getElementById('store-search').value.trim();
  const cats=Array.from(selectedCats),center=map.native.getCenter();
  if(!cats.length)return;
  if(textSearch&&!query){showToast('店舗名を入力してください');return;}
  searchHint('Googleの店舗情報を検索中…');
  try{
    const {Place,SearchNearbyRankPreference}=await google.maps.importLibrary('places');
    const results=[];let failed=0,completed=0;
    if(token!==placeSearchVersion)return;
    const jobs=textSearch?['text']:cats.filter(k=>k!=='oth');
    const incremental=new Set();
    let next=0;
    await Promise.all(Array.from({length:Math.min(3,jobs.length)},async()=>{
      while(next<jobs.length&&token===placeSearchVersion){
        const cat=jobs[next++];
        try{
          const request=async()=>cat==='text'||cat==='hyaku'
            ?await Place.searchByText({textQuery:cat==='text'?query:'100円ショップ',fields:PLACE_FIELDS,locationBias:{center,radius:1500},maxResultCount:20,language:'ja',region:'jp'})
            :await Place.searchNearby({fields:PLACE_FIELDS,locationRestriction:{center,radius:['super','hosp'].includes(cat)?3000:1500},includedTypes:PLACE_TYPES[cat],maxResultCount:20,rankPreference:SearchNearbyRankPreference.DISTANCE});
          const result=await request();
          if(token!==placeSearchVersion)return;
          results.push({cat,places:result.places||[]});completed++;
          for(const p of result.places||[]){
            if(!textSearch&&(inferCategory(p)==='oth'||(cat==='hyaku'&&inferCategory(p)!=='hyaku')))continue;
            const store=rememberPlace(p);if(store)incremental.add(store.id);
          }
          for(const id of incremental)placeSearchResults.add(id);
          if(textSearch){selectedCats=new Set(ALL_CATS);allMode=true;paintChips();}
          renderOsmStores();
          searchHint('店舗を読み込み中… '+completed+'/'+jobs.length+'カテゴリ（取得 '+incremental.size+'件）');
        }catch(e){failed++;}
      }
    }));
    if(token!==placeSearchVersion)return;
    if(jobs.length&&!completed)throw new Error('All searches failed');
    const ids=new Set();
    // Failed categories retain their previous results; successful categories are refreshed.
    if(failed)for(const id of placeSearchResults){if(!results.some(r=>r.cat===osmStores[id]?.cat))ids.add(id);}
    for(const result of results)for(const p of result.places){
      if(!textSearch&&inferCategory(p)==='oth')continue;
      if(result.cat==='hyaku'&&inferCategory(p)!=='hyaku')continue;
      const s=rememberPlace(p);if(s)ids.add(s.id);
    }
    // Other stores added through name searches remain available when selecting Other.
    if(cats.includes('oth'))for(const id of placeSearchResults)if(osmStores[id]?.cat==='oth')ids.add(id);
    placeSearchResults=ids;
    if(textSearch){selectedCats=new Set(ALL_CATS);allMode=true;paintChips();renderGoogleResults();}
    renderOsmStores();redrawReports();
    searchHint(!jobs.length?'「その他」は店舗名検索・手動投稿で追加できます。':
      'Google検索 '+placeSearchResults.size+'件（カテゴリ別に取得・全店網羅ではありません）'+(failed?'。一部のカテゴリで検索に失敗しました。再検索してください。':'。移動後は「この周辺を検索」'));
  }catch(e){if(token===placeSearchVersion)searchHint('店舗検索に失敗しました。Places API (New)・キーの設定・通信を確認してください。既存の表示は残しています。');}
}
function renderGoogleResults(){
  const box=document.getElementById('search-results');box.replaceChildren();
  for(const id of placeSearchResults){const s=osmStores[id],d=document.createElement('button');d.className='sr-item';d.style.width='100%';d.textContent=s.name+' '+s.address;d.onclick=()=>gotoSearchResult({lat:s.lat,lng:s.lng,name:s.name});box.append(d);}
  if(!box.children.length)box.textContent='店舗が見つかりませんでした。検索語や場所を変えてください。';box.style.display='block';
}
function resolveOsmName(s){return s.name||'名称未取得';}
function reportDisplayName(d){return d.placeId?(osmStores[d.placeId]?.name||'店舗情報を取得してください'):d.storeName||'手動登録';}
function reportPosition(d){return d.placeId?osmStores[d.placeId]:d;}
function redrawReports(){markers.forEach(m=>m.remove());markers=[];allReports.forEach(d=>{const p=reportPosition(d);if(p&&p.lat&&p.lng)createMarker({...d,lat:p.lat,lng:p.lng});});renderList();}
async function hydrateReports(){
  const candidates=allReports.filter(d=>d.placeId&&d.status!=='removed'&&!osmStores[d.placeId]).slice(0,reportResolutionLimit);
  let index=0,failed=0;await Promise.all(Array.from({length:3},async()=>{while(index<candidates.length){const d=candidates[index++];try{await resolvePlace(d.placeId);}catch{failed++;}}}));
  redrawReports();renderOsmStores();
  const unresolved=allReports.filter(d=>d.placeId&&d.status!=='removed'&&!osmStores[d.placeId]).length;
  const el=document.getElementById('unresolved-reports');el.hidden=!unresolved;el.textContent=unresolved?'位置未取得の報告 '+unresolved+'件：さらに読み込む（最大30件）':'';
  if(failed)showToast('一部の店舗情報を取得できません。再検索・再読込できます');
}
function addPlaceAttribution(div,s){
  if(s.address){const p=document.createElement('p');p.textContent=s.address;div.append(p);}
  if(/^https:\/\//.test(s.url||'')){const a=document.createElement('a');a.href=s.url;a.target='_blank';a.rel='noopener';a.textContent='Googleマップで店舗情報を確認';div.append(a);}
  for(const at of s.attributions||[]){const a=document.createElement('a');a.textContent=at.provider||'';if(/^https:\/\//.test(at.providerURI||''))a.href=at.providerURI;a.target='_blank';a.rel='noopener';div.append(document.createElement('br'),a);}
}


// 蓄積済みの店舗から、選択カテゴリ×表示範囲のものだけ描画
function renderOsmStores() {
  if(!osmLayer) return;
  osmLayer.clearLayers();
  if(selectedCats.size===0 || map.getZoom() < OSM_MIN_ZOOM) return;
  const b = map.getBounds().pad(0.1);
  let n = 0;
  Object.values(osmStores).forEach(s => {
    if(!placeSearchResults.has(s.id) && !allReports.some(r=>r.placeId===s.id))return;
    if(removedOsmIds.has(String(s.id))) return; // 削除マーク済みは出さない
    if(!selectedCats.has(s.cat)) return;
    if(!b.contains([s.lat, s.lng])) return;
    const color = CAT_META[s.cat].color;
    const chain = getChainForStore(s); // チェーン一括が効いていれば状態を返す
    const iconHtml = chain
      ? '<div style="width:14px;height:14px;border-radius:50%;background:'+getMarkerColor(chain.status)+';border:3px solid '+color+';box-shadow:0 2px 5px rgba(0,0,0,.45);"></div>'
      : '<div style="width:14px;height:14px;border-radius:50%;background:#fff;border:3px solid '+color+';box-shadow:0 2px 5px rgba(0,0,0,.4);"></div>';
    const icon = G.divIcon({ html: iconHtml, className:'', iconAnchor:[10,10], popupAnchor:[0,-10] });
    const m = G.marker([s.lat, s.lng], { icon, pane:'osmPane', storeKey:s.id, category:s.cat });
    const div = document.createElement('div');
    div.innerHTML = '<b style="font-size:13px;">'+esc(resolveOsmName(s))+'</b><br>'
      + '<span style="font-size:11px;color:#777;">'+CAT_META[s.cat].emoji+' '+CAT_META[s.cat].label
      + (s.brand ? '・'+esc(s.brand) : '') + '</span>'
      + (chain ? '<div style="margin-top:6px;font-size:12px;">'+getStatusLabel(chain.status)
          + '<span class="chain-badge">チェーン一括</span>'
          + (chain.message ? '<br><span style="color:#555;">'+esc(chain.message)+'</span>' : '') + '</div>' : '');
    const btn = document.createElement('button');
    btn.className = 'popup-btn popup-btn-update';
    btn.textContent = '📤 この店の状況を報告する';
    btn.onclick = () => reportOsmStore(s);
    div.appendChild(btn);
    addPlaceAttribution(div,s);
    m.bindPopup(div);
    osmLayer.addLayer(m);
    n++;
  });
  const loaded = Object.keys(osmStores).length;
  osmSetHint(n ? (n + '件の店舗を表示中')
    : (loaded ? 'この範囲に店舗なし' : '店舗データ未配置（okinawa_stores.js）'));
}

// OSM店舗から報告フォームを開く（店名・座標を自動入力）
function reportOsmStore(s) {
  userMovedMap=true;
  editingId = null;
  selectedStatus = null;
  ['open','limited','closed'].forEach(t => { document.getElementById('btn-'+t).className='status-btn'; });
  tapLat = Number(s.lat).toFixed(6);
  tapLng = Number(s.lng).toFixed(6);
  if(tempMarker) map.removeLayer(tempMarker);
  const icon = G.divIcon({
    html: '<div style="width:20px;height:20px;border-radius:50%;background:#666;border:3px solid white;box-shadow:0 2px 6px rgba(0,0,0,0.5);"></div>',
    className:'', iconAnchor:[10,10]
  });
  tempMarker = G.marker([tapLat, tapLng], {icon}).addTo(map);
  const resolved = resolveOsmName(s);
  document.getElementById('store-name').value = resolved;
  document.getElementById('original-store-name').value = resolved;
  document.getElementById('store-del-btn').style.display = 'block';
  setNameReadonly(true);
  document.getElementById('place-id').value = s.id || '';
  document.getElementById('store-rename-btn').style.display='none';
  document.getElementById('report-category').value = (s.cat && CAT_META[s.cat]) ? s.cat : 'oth';
  updateStatusButtonLabels();
  document.getElementById('comment').value = '';
  document.getElementById('panel').style.display = 'block';
  document.getElementById('pin-coords').textContent = 'タップした場所：' + tapLat + ', ' + tapLng;
  document.getElementById('map-hint').textContent = '✏️ 状況を選んで報告してください';
  enterReportLayout();
  map.closePopup();
}

// ════════════════════════════════════════════════════════════
//  チェーン一括ステータス（サンエー型：全店一斉の閉店/再開）
//  ・新シート ChainStatus（GAS側）から取得。未対応でも[]として安全に動く。
//  ・closeAt/openAt があれば、現在時刻から状態を自動算出（営業→休業→再開）。
//  ・OSM店舗の brand と突合し、該当店のリングを状態色で塗る。
// ════════════════════════════════════════════════════════════
let chainStatus = [];

// ブランド名の正規化（記号・空白差を無視して突合）
function normBrand(s) {
  return String(s||'').toLowerCase().replace(/[\s\-・,，]/g, '');
}

// 沖縄に多い主なチェーン。OSMに name しか無い店舗から候補を拾うために使う。
const KNOWN_BRANDS = [
  'サンエー','かねひで','タウンプラザかねひで','イオン','マックスバリュ','ユニオン','りうぼう','丸大',
  'ファミリーマート','ローソン','セブン-イレブン','ココストア','ホットスパー',
  'ダイコクドラッグ','マツモトキヨシ','サンドラッグ','ココカラファイン','くすりの福太郎','大屋薬局',
  'メイクマン','カインズ','コーナン','ホームセンターさくもと'
];

// 店舗から「チェーン候補名」を推定（brand＋既知ブランドのname前方一致）
function storeBrandCandidates(s) {
  const out = new Set();
  if(s.brand) out.add(s.brand);
  const nb = normBrand(s.name);
  KNOWN_BRANDS.forEach(b => { if(nb && nb.startsWith(normBrand(b))) out.add(b); });
  return out;
}

// チェーン情報の読み込み（失敗・未対応時も従来通り動くよう握りつぶす）
async function loadChains(){
 try{const r=await apiCall({action:'chains'});chainStatus=r.chains||[];renderOsmStores();renderChainList();}
 catch(e){document.getElementById('report-sync').textContent='チェーン情報を取得できません：'+e.message+'（既存の表示は保持）';}
}

// 現在時刻から実効状態を算出
function chainEffectiveStatus(rec) {
  if(rec.mode === 'fixed') return { status: rec.status || 'open', message: rec.message };
  const now = new Date();
  const close = rec.closeAt ? new Date(rec.closeAt) : null;
  const open  = rec.openAt  ? new Date(rec.openAt)  : null;
  if(close && open) {
    if(now >= close && now < open) return { status:'closed', message: rec.message };
    return { status:'open', message: rec.message };
  }
  if(open)  return { status:(now < open  ? 'closed' : 'open'), message: rec.message };
  if(close) return { status:(now >= close ? 'closed' : 'open'), message: rec.message };
  return { status:'open', message: rec.message };
}

// OSM店舗に効くチェーンを探す（なければnull）
// brand が無く name しか無い店舗（サンエー為又店 等）も name 前方一致で拾う
function getChainForStore(s) {
  if(!chainStatus.length) return null;
  const brandKey = s.brand ? normBrand(s.brand) : '';
  const nameKey = normBrand(s.name);
  for(const rec of chainStatus) {
    const keys = [rec.brand].concat(String(rec.aliases||'').split(',')).map(normBrand).filter(Boolean);
    for(const key of keys) {
      if((brandKey && brandKey === key) || (nameKey && nameKey.startsWith(key))) {
        const eff = chainEffectiveStatus(rec);
        return { status: safeStatus(eff.status), message: eff.message || '', brand: rec.brand };
      }
    }
  }
  return null;
}

// ── 管理モーダル ──
function openChainModal() {
  if(!map)return;
  populateBrandList();
  renderChainList();
  document.getElementById('chain-modal').style.display = 'flex';
}
function closeChainModal() {
  document.getElementById('chain-modal').style.display = 'none';
}
function onChainModeChange() {
  const m = document.getElementById('chain-mode').value;
  document.getElementById('chain-schedule-fields').style.display = (m==='schedule') ? 'block' : 'none';
  document.getElementById('chain-fixed-fields').style.display = (m==='fixed') ? 'block' : 'none';
}
// 入力候補：いま地図に表示されている範囲の店舗から推定したブランドのみ
function populateBrandList() {
  const dl = document.getElementById('brand-list');
  if(!dl) return;
  const set = new Set();
  const inView = map.getBounds().pad(0.1);
  Object.values(osmStores).forEach(s => {
    if(!inView.contains([s.lat, s.lng])) return;
    storeBrandCandidates(s).forEach(b => set.add(b));
  });
  const arr = Array.from(set).sort();
  dl.innerHTML = arr.map(b => '<option value="'+esc(b)+'">').join('');
}
// 登録中チェーンの一覧
function renderChainList() {
  const box = document.getElementById('chain-list');
  if(!box) return;
  if(!chainStatus.length) { box.innerHTML = '<div style="font-size:12px;color:#aaa;">なし</div>'; return; }
  box.innerHTML = '';
  chainStatus.forEach(rec => {
    const eff = chainEffectiveStatus(rec);
    const item = document.createElement('div');
    item.className = 'chain-item';
    item.innerHTML = '<span><b>'+esc(rec.brand)+'</b> '+getStatusLabel(safeStatus(eff.status))
      + (rec.message ? '<br><span style="color:#999;">'+esc(rec.message)+'</span>' : '') + '</span>';
    const del = document.createElement('button');
    del.className = 'chain-del';
    del.textContent = '削除';
    del.onclick = () => deleteChain(rec);
    item.appendChild(del);
    box.appendChild(item);
  });
}
// 登録・更新
async function submitChain() {
  const brand = document.getElementById('chain-brand').value.trim();
  const mode = document.getElementById('chain-mode').value;
  const pin = document.getElementById('chain-pin').value.trim();
  if(!brand) { showToast('⚠️ ブランド名を入力してください'); return; }
  if(!pin) { showToast('⚠️ 管理PINを入力してください'); return; }
  const btn = document.getElementById('chain-submit-btn');
  btn.disabled = true; btn.textContent = '登録中...';
  try {
    await apiCall({
      action: 'postChain',
      id: 'chain_' + normBrand(brand),  // 同じブランドは上書き更新（重複登録を防ぐ）
      brand: brand,
      aliases: document.getElementById('chain-aliases').value.trim(),
      area: '全域',
      mode: mode,
      status: document.getElementById('chain-status').value,
      closeAt: (mode==='schedule') ? document.getElementById('chain-close').value : '',
      openAt:  (mode==='schedule') ? document.getElementById('chain-open').value  : '',
      message: document.getElementById('chain-message').value.trim(),
      source: document.getElementById('chain-source').value.trim(),
      updatedBy: myNickname || '管理者',
      deviceId: getDeviceId(),
      pin: pin
    });
    showToast('✅ チェーン情報を登録しました');
    document.getElementById('chain-pin').value = '';
    await loadChains();
    closeChainModal();  // 登録後はモーダルを閉じる
  } catch(e) {
    showToast('⚠️ ' + (e.message || '登録に失敗しました'));
  } finally {
    btn.disabled = false; btn.textContent = '📤 登録する';
  }
}
// 削除（PINを都度確認）
async function deleteChain(rec) {
  const pin = prompt('削除には管理PINを入力してください');
  if(!pin) return;
  try {
    await apiCall({ action:'deleteChain', id: rec.id, pin: pin });
    showToast('🗑️ 削除しました');
    await loadChains();
  } catch(e) {
    showToast('⚠️ ' + (e.message || '削除に失敗しました'));
  }
}

// ── 初期化 ──
async function showHiddenStores(){
 const removed=allReports.filter(d=>d.status==='removed');const box=document.getElementById('search-results');box.replaceChildren();
 if(!removed.length)box.textContent='非表示の店舗はありません';
 for(const r of removed){const b=document.createElement('button');b.className='sr-item';b.textContent=(r.placeId?(osmStores[r.placeId]?.name||'名称未取得の店舗（'+formatDate(r.timestamp)+'）'):r.storeName)+' の非表示を解除';b.onclick=async()=>{const pin=prompt('管理PINを入力してください（最新報告と同じ端末なら空欄でも可）');if(pin===null)return;try{await apiCall({action:'delete',id:r.id,pin});await loadData();showHiddenStores();}catch(e){showToast(e.message);}};box.append(b);}box.style.display='block';
}
function showGuide(){document.getElementById('guide-modal').style.display='flex';}
function closeGuide(){
  document.getElementById('guide-modal').style.display='none';
  try{localStorage.setItem('disaster_google_guide_seen','1');}catch(e){}
  if(!myNickname)document.getElementById('nickname-modal').style.display='flex';
}
function startDisasterMap() {
  // ニックネーム確認（初回はガイド→はじめる→ニックネームの順）
  const saved = localStorage.getItem('disaster_google_nickname');
  if(saved) {
    myNickname = saved;
    document.getElementById('reporter-name').value = saved;
  }
  let guideSeen='';
  try{guideSeen=localStorage.getItem('disaster_google_guide_seen');}catch(e){}
  if(!guideSeen){
    showGuide();
  } else if(!saved) {
    document.getElementById('nickname-modal').style.display = 'flex';
  }

  // Google Maps上に既存店舗と報告を重ねる
  map = G.map('map').setView([26.591, 127.977], 14);
  osmLayer = G.layerGroup().addTo(map);
  // 地図移動が落ち着いたら取得（デバウンス600ms）
  map.on('moveend', function() {
    renderList();             // 表示範囲のリストに即更新
    clearTimeout(osmTimer);
    renderOsmStores();
  });
  // 起動時はすべてのカテゴリをON
  allMode = true;
  selectedCats = new Set(ALL_CATS);
  paintChips();
  // 地図の大きさが確定してから取得（直後だと範囲がほぼ点になり0件になるため）
  map.invalidateSize();
  locateMe(true);

  // 地図タップでピン
  map.on('click', function(e) {
    userMovedMap=true;
    tapLat = e.latlng.lat.toFixed(6);
    tapLng = e.latlng.lng.toFixed(6);
    // 新規（空き地）報告なので、前回のOSM店舗報告・更新の状態をリセット
    editingId = null;
    document.getElementById('place-id').value = '';
    document.getElementById('store-name').value = '';
    document.getElementById('original-store-name').value = '';
    document.getElementById('report-category').value = '';
    selectedStatus = null;
    ['open','limited','closed'].forEach(t => { document.getElementById('btn-'+t).className = 'status-btn'; });
    if(tempMarker) map.removeLayer(tempMarker);
    const icon = G.divIcon({
      html: '<div style="width:20px;height:20px;border-radius:50%;background:#666;border:3px solid white;box-shadow:0 2px 6px rgba(0,0,0,0.5);"></div>',
      className: '', iconAnchor:[10,10]
    });
    tempMarker = G.marker([tapLat, tapLng], {icon}).addTo(map);
    // 新規報告：名称は自由入力、変更・削除ボタンは対象がないので非表示
    document.getElementById('store-del-btn').style.display = 'none';
    document.getElementById('store-rename-btn').style.display = 'none';
    setNameReadonly(false);
    updateStatusButtonLabels();
    document.getElementById('panel').style.display = 'block';
    document.getElementById('pin-coords').textContent = 'タップした場所：' + tapLat + ', ' + tapLng;
    document.getElementById('map-hint').textContent = '✏️ 下のフォームに店舗情報を入力してください';
    enterReportLayout();
  });

  // 明示した現在地ボタンで取得。初期表示は名護で、拒否しても検索・報告可能。

  loadData();
  loadChains();
  // 2分ごとに自動更新（入力パネルを開いている間はスキップ）
  // 災害時は状況が刻々と変わるため、開きっぱなしでも最新が見えるようにする
  setInterval(function() {
    if(!document.hidden && document.getElementById('panel').style.display !== 'block') { loadData(); loadChains(); }
  }, Math.max(30000,Number(window.DISASTER_MAP_CONFIG?.reportRefreshMs)||30000));
  // チェーン一括は時刻で状態が変わるので、1分ごとに色だけ更新（再開時刻の自動反映）
  setInterval(function() { renderOsmStores(); }, 60000);
}
window.addEventListener('load',()=>{
  const configured=String(window.DISASTER_MAP_CONFIG?.googleMapsApiKey||'').trim();
  if(configured&&configured!=='YOUR_GOOGLE_MAPS_API_KEY')loadDisasterGoogleMaps(configured);
  else googleNotice('APIキー未設定です。maps-config.js に設定するか、確認用の入力欄を使ってください。');
});



// The close control shares the existing cancel behavior and never submits a report.
{
 const heading=document.querySelector('#panel h2');
 if(heading&&!document.getElementById('panel-close')){
  heading.style.cssText+=';position:relative;min-height:40px;padding-right:48px;display:flex;align-items:center';
  const close=document.createElement('button');close.id='panel-close';close.type='button';close.textContent='×';close.setAttribute('aria-label','報告画面を閉じる');
  close.style.cssText='position:absolute;right:0;top:0;width:40px;height:40px;border:0;border-radius:6px;background:#f3f3f3;color:#444;font-size:28px;cursor:pointer';
  close.onclick=cancelPin;heading.append(close);
 }
}
