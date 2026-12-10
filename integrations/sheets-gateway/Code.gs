/* 페이스 공통 저장 창구 v1. 토큰/요청 본문은 기록하거나 저장하지 않습니다.
 * 모든 시트 쓰기는 요청자의 OAuth 토큰을 사용합니다. 소유자 권한은 허용 명단 읽기에만 사용합니다.
 * Script Properties 설정은 README를 참고하세요. */
// 배포용 파일에는 현재 앱 설정을 채워 제공합니다. 저장소 기본값은 빈 상태(거부)입니다.
var PACE_SETUP = {clientId:'',accessSheetId:'',sheetIds:[],emails:[]};
var PACE_VERSION = 'pace-sheets-gateway-v6';
var PACE_LEASE_MS = 120000;
var PACE_RECEIPT_MS = 21600000;

function doGet() { return json_({ok:true, version:PACE_VERSION, configured:!!PropertiesService.getScriptProperties().getProperty('PACE_CLIENT_ID')}); }
function doPost(e) {
  var stage='요청 확인';
  try {
    if (!e || !e.postData || e.postData.contents.length > 12000000) fail_('BAD_REQUEST','잘못되었거나 너무 큰 저장 요청입니다.');
    var req = JSON.parse(e.postData.contents);
    stage='계정 인증';
    var actor = authenticate_(req.accessToken);
    stage='시트 접근';
    var resource = resource_(req.resourceId, actor, req.accessToken);
    if (req.action === 'status') return json_({ok:true, data:publicLease_(readLease_(resource.key))});
    if (req.action === 'result') return json_({ok:true, data:result_(req.requestId, actor)});
    if (!['acquire','renew','release','write'].includes(req.action)) fail_('BAD_REQUEST','지원하지 않는 요청입니다.');
    stage='저장 잠금';
    var mutex = LockService.getScriptLock();
    if (!mutex.tryLock(500)) fail_('BUSY','다른 업로드를 처리 중입니다. 잠시 후 다시 저장해 주세요.', {owner:publicLease_(readLease_(resource.key))});
    stage='저장 '+req.action;
    try { return json_({ok:true, data:locked_(req, actor, resource)}); }
    finally { mutex.releaseLock(); }
  } catch (err) { return json_({ok:false, error:{code:err.paceCode || 'SERVER_ERROR', message:err.paceCode ? err.message : '공통 저장 오류 ['+stage+']: '+safeError_(err,typeof req!=="undefined"?req:null), details:err.paceDetails || null}}); }
}
function locked_(req, actor, resource) {
  var props = PropertiesService.getScriptProperties(), key = resource.key, lease = readLease_(key), now = Date.now();
  if (req.action === 'acquire') {
    if (lease && lease.expiresAt > now) fail_('BUSY',lease.ownerName+'님이 업로드 중입니다. 작성 내용은 유지됩니다.',{owner:publicLease_(lease)});
    var watch = Array.isArray(req.watchTabs) ? req.watchTabs : [];
    if (watch.length > 3 || watch.some(function(t){return typeof t !== 'string' || !t || t.length > 100;})) fail_('BAD_REQUEST','일정표 이름을 확인해 주세요.');
    var secret = Utilities.getUuid()+Utilities.getUuid();
    lease = {id:Utilities.getUuid(), secretHash:hash_(secret), sub:actor.sub, ownerName:actor.name, ownerEmail:actor.email, expiresAt:now+PACE_LEASE_MS, watchTabs:watch};
    lease.watchIds={};
    if (resource.id !== '__create__') lease.snapshot = snapshot_(resource.id, watch, req.accessToken,lease.watchIds);
    lease.expiresAt=Date.now()+PACE_LEASE_MS;
    props.setProperty(key,JSON.stringify(lease));
    return {id:lease.id, secret:secret, expiresAt:lease.expiresAt, ownerName:actor.name};
  }
  // 영수증을 먼저 확인해 응답 유실 후 동일 저장 요청이 두 번 실행되지 않게 한다.
  if (req.action === 'write') {
    validRequestId_(req.requestId);
    var receiptKey = receiptKey_(actor,req.requestId), prior = parse_(props.getProperty(receiptKey));
    var digest = hash_(JSON.stringify([req.resourceId,req.path,req.method,req.body,req.closeWatch===true]));
    if (prior) {
      if (prior.digest !== digest) fail_('REPLAY_MISMATCH','동일 요청 번호에 다른 내용이 들어왔습니다.');
      return receiptValue_(prior);
    }
  }
  if (!lease || lease.id !== req.leaseId || lease.sub !== actor.sub || hash_(String(req.secret || '')) !== lease.secretHash || lease.expiresAt <= now) fail_('LEASE_LOST','저장 순서가 만료됐습니다. 최신 내용을 확인한 뒤 다시 저장해 주세요.');
  if (req.action === 'release') {
    if (!lease.uncertain) props.deleteProperty(key);
    return {released:!lease.uncertain};
  }
  if (lease.uncertain) fail_('WRITE_UNCERTAIN','이전 업로드 결과를 확인해야 합니다. 시트를 다시 불러와 확인해 주세요.');
  if (req.action === 'renew') {
    lease.expiresAt = now+PACE_LEASE_MS;props.setProperty(key,JSON.stringify(lease));return {expiresAt:lease.expiresAt};
  }
  validatePath_(req,resource.id);
  var touches=touchesWatched_(req,lease);
  if(lease.closedWatch&&touches)fail_('WATCH_CLOSED','이 저장 작업의 표 반영은 이미 끝났습니다. 새 저장 작업으로 다시 확인해 주세요.');
  if (resource.id !== '__create__' && !lease.closedWatch && lease.snapshot !== snapshot_(resource.id,lease.watchTabs,req.accessToken)) fail_('CONFLICT','저장 준비 중 시트 내용이 바뀌었습니다. 최신 시트를 다시 불러와 변경 내용을 확인해 주세요.');
  lease.expiresAt = now+PACE_LEASE_MS;props.setProperty(key,JSON.stringify(lease));
  var record = {state:'pending',digest:digest,expiresAt:now+PACE_RECEIPT_MS};
  prune_(props,now);
  var stored=props.getProperties(),used=Object.keys(stored).reduce(function(sum,k){return sum+k.length+stored[k].length;},0);
  if(used>400000)fail_('BUSY','저장 확인 기록이 많습니다. 잠시 후 다시 시도해 주세요.');
  props.setProperty(receiptKey,JSON.stringify(record));
  var response;
  try { response = UrlFetchApp.fetch('https://sheets.googleapis.com'+req.path,{method:req.method.toLowerCase(),contentType:'application/json',payload:req.body,headers:{Authorization:'Bearer '+req.accessToken},muteHttpExceptions:true}); }
  catch (err) { quarantine_(props,key,lease,receiptKey,record);fail_('WRITE_UNCERTAIN','구글 저장 결과를 확인하지 못했습니다. 중복 업로드하지 말고 시트를 다시 불러와 확인해 주세요.'); }
  var status = response.getResponseCode(), body = parse_(response.getContentText());
  if (status >= 500) {quarantine_(props,key,lease,receiptKey,record);fail_('WRITE_UNCERTAIN','구글 응답이 지연됐습니다. 저장 결과 확인 후 다시 시도해 주세요.');}
  if (status < 200 || status >= 300) {
    record.state='failed';record.error={code:'GOOGLE_API',message:status===403?'이 구글 계정에 시트 편집 권한이 없습니다.':status===401?'구글 연결이 만료됐습니다. 다시 로그인해 주세요.':'구글시트 저장을 거절했습니다. 시트 상태와 권한을 확인해 주세요.',details:{status:status}};
    props.setProperty(receiptKey,JSON.stringify(record));fail_(record.error.code,record.error.message,record.error.details);
  }
  if (resource.id === '__create__' && body && body.spreadsheetId) props.setProperty('pace-created:'+body.spreadsheetId,JSON.stringify({sub:actor.sub,createdAt:now}));
  // 쓰기는 성공했으므로 그 사실을 먼저 보관한다. 후속 읽기 실패를 쓰기 실패로 오해하지 않는다.
  // 구글 저장 성공은 압축 전에 먼저 기록한다. 후처리가 실패해도 재실행하지 않는다.
  record.state='applied';props.setProperty(receiptKey,JSON.stringify(record));
  try {record.result=encode_(body);if(record.result.length<=7500)record.state='done';else delete record.result;}catch(err){delete record.result;}
  props.setProperty(receiptKey,JSON.stringify(record));prune_(props,now);
  // 표 반영을 마친 뒤에는 그 표에 대한 추가 쓰기를 금지한다. 변경 기록만 남기는 동안 큰 표를 재조회하지 않는다.
  if(req.closeWatch===true)lease.closedWatch=true;
  try { if(resource.id!=='__create__'&&!lease.closedWatch)lease.snapshot=snapshot_(resource.id,lease.watchTabs,req.accessToken); }
  catch(err){lease.uncertain=true;}
  lease.expiresAt=Date.now()+PACE_LEASE_MS;props.setProperty(key,JSON.stringify(lease));
  return body;
}
function quarantine_(props,key,lease,receiptKey,record) {
  record.state='unknown';props.setProperty(receiptKey,JSON.stringify(record));lease.uncertain=true;lease.expiresAt=Date.now()+300000;props.setProperty(key,JSON.stringify(lease));
}
function authenticate_(token) {
  if(typeof token!=='string'||token.length<12||token.length>8000)fail_('AUTH_REQUIRED','구글 로그인이 필요합니다.');
  var props=PropertiesService.getScriptProperties(),client=props.getProperty('PACE_CLIENT_ID');
  if(!client)fail_('NOT_CONFIGURED','저장 창구의 앱 ID를 먼저 설정해 주세요.');
  var cache=CacheService.getScriptCache(),key='auth:'+hash_(token),identity=parse_(cache.get(key));
  if(!identity){
    var info=googleJson_('https://oauth2.googleapis.com/tokeninfo?access_token='+encodeURIComponent(token));
    if([info.aud,info.azp,info.audience,info.issued_to].indexOf(client)<0||Number(info.expires_in)<30)fail_('AUTH_REQUIRED','이 앱의 유효한 구글 연결을 사용해 주세요.');
    var user=googleJson_('https://www.googleapis.com/oauth2/v2/userinfo',token);
    if(!user.id||!user.email||!(user.verified_email===true||user.email_verified===true))fail_('AUTH_REQUIRED','인증된 구글 계정이 필요합니다.');
    identity={sub:String(user.id),email:String(user.email).toLowerCase(),name:String(user.name||user.email)};
    cache.put(key,JSON.stringify(identity),30);
  }
  var allowed=allowedUsers_(),name=allowed[identity.email];
  if(!name)fail_('FORBIDDEN','앱 사용 허용 명단에 없는 계정입니다.');
  return {sub:identity.sub,email:identity.email,name:name===true?identity.name:name};
}
function allowedUsers_(){
  var props=PropertiesService.getScriptProperties(),users={},manual=String(props.getProperty('PACE_ALLOWED_EMAILS')||'').split(/[,;\n]+/);
  manual.forEach(function(email){if(email.trim())users[email.trim().toLowerCase()]=true;});
  var id=props.getProperty('PACE_ACCESS_SHEET_ID');
  if(id){
    var cache=CacheService.getScriptCache(),cacheKey='roster:'+hash_(id),cached=parse_(cache.get(cacheKey));
    if(cached)Object.assign(users,cached);
    else{
      var range="'"+String(props.getProperty('PACE_USERS_TAB')||'사용자').replace(/'/g,"''")+"'!A:I";
      var data=googleJson_('https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(id)+'/values/'+encodeURIComponent(range),ScriptApp.getOAuthToken());
      var rows=data.values||[],header=rows[0]||[],emailCol=header.indexOf('이메일'),nameCol=header.indexOf('이름'),stateCol=header.indexOf('상태'),roster={};
      if(emailCol<0)fail_('NOT_CONFIGURED','권한 시트의 이메일 머리글을 확인해 주세요.');
      rows.slice(1).forEach(function(row){var email=String(row[emailCol]||'').trim().toLowerCase();if(email.indexOf('@')>0&&!/@pending$/.test(email)&&!(stateCol>=0&&/비활성|중지|퇴사/.test(String(row[stateCol]||''))))roster[email]=String(row[nameCol]||email);});
      cache.put(cacheKey,JSON.stringify(roster),30);Object.assign(users,roster);
    }
  }
  if(!Object.keys(users).length)fail_('NOT_CONFIGURED','허용 이메일 또는 권한 시트를 설정해 주세요.');
  return users;
}
function resource_(id,actor,token){
  var props=PropertiesService.getScriptProperties();
  if(id==='__create__')return {id:id,key:'pace-lease:'+hash_('create:'+actor.sub)};
  if(typeof id!=='string'||!/^[-_A-Za-z0-9]{20,}$/.test(id))fail_('BAD_REQUEST','시트 주소를 확인해 주세요.');
  var allowed=String(props.getProperty('PACE_ALLOWED_SHEET_IDS')||'').split(/[,;\s]+/);
  var created=parse_(props.getProperty('pace-created:'+id));
  if(allowed.indexOf(id)<0&&!created)fail_('FORBIDDEN','공통 저장에 등록되지 않은 시트입니다. 관리자에게 알려 주세요.');
  // 명단에 있어도 시트를 볼 권한이 없으면 소유자/잠금 정보를 볼 수 없다.
  // 실제 쓰기 권한은 모든 Google API 요청에서 요청자 토큰으로 다시 검사된다.
  var cache=CacheService.getScriptCache(),accessKey='sheet-access:'+hash_(token+':'+id);
  if(!cache.get(accessKey)){googleJson_('https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(id)+'?fields=spreadsheetId',token);cache.put(accessKey,'1',30);}
  return {id:id,key:'pace-lease:'+hash_('sheet:'+id)};
}
function snapshot_(id,tabs,token,scope){
  var base='https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(id);
  var meta=googleJson_(base+'?fields=sheets(properties(sheetId,title,gridProperties(rowCount,columnCount)),merges)',token);
  var names=(meta.sheets||[]).map(function(s){return s.properties.title;}).sort(),parts=[names];
  tabs.forEach(function(tab){
    if(names.indexOf(tab)<0){parts.push([tab,null]);return;}
    var range="'"+tab.replace(/'/g,"''")+"'";
    var sheet=meta.sheets.filter(function(s){return s.properties.title===tab;})[0];
    if(scope)scope[tab]=sheet.properties.sheetId;
    // 빈 영역 전체의 서식까지 한 응답으로 읽으면 Google 응답이 잘릴 수 있다.
    // 값·수식이 있는 표의 크기를 먼저 확인하고, 그 표의 값·서식·메모는 작은 블록으로 비교한다.
    var values=googleJson_(base+'/values/'+encodeURIComponent(range)+'?valueRenderOption=FORMULA',token).values||[];
    var rows=values.length,cols=values.reduce(function(n,row){return Math.max(n,row.length);},0);
    parts.push([tab,sheet.properties,sheet.merges||[],rows,cols]);
    for(var row=0;row<rows;row+=100){
      for(var col=0;col<cols;col+=50){
        var endRow=Math.min(rows,row+100),endCol=Math.min(cols,col+50);
        var block=range+'!'+columnName_(col+1)+(row+1)+':'+columnName_(endCol)+endRow;
        var query='?includeGridData=true&ranges='+encodeURIComponent(block)+'&fields=sheets(data(startRow,startColumn,rowData(values(userEnteredValue,userEnteredFormat,note))))';
        var page=googleJson_(base+query,token);
        parts.push([row,col,hash_(JSON.stringify(canonical_(page)))]);
      }
    }
  });
  return hash_(JSON.stringify(canonical_(parts)));
}
function columnName_(n){var result='';while(n>0){n--;result=String.fromCharCode(65+n%26)+result;n=Math.floor(n/26);}return result;}
function touchesWatched_(req,lease){
  var tabs=lease.watchTabs||[],ids=Object.keys(lease.watchIds||{}).map(function(t){return lease.watchIds[t];});
  if(!tabs.length||!ids.length)return true;
  function watchedRange(range){var m=String(range||'').match(/^(?:'((?:[^']|'')+)'|([^!]+))!/);return !m||tabs.indexOf(m[1]?m[1].replace(/''/g,"'"):m[2])>=0;}
  var body=JSON.parse(req.body);
  if(req.path.indexOf('/values/')>=0){var part=req.path.split('/values/')[1].split(':append')[0];return watchedRange(decodeURIComponent(part));}
  if(req.path.indexOf('/values:batchUpdate')>=0)return !Array.isArray(body.data)||body.data.some(function(d){return watchedRange(d.range);});
  if(!Array.isArray(body.requests))return true;
  return body.requests.some(function(op){
    if(op.addSheet)return tabs.indexOf((op.addSheet.properties||{}).title)>=0;
    var found=[],walk=function(v){if(!v||typeof v!=='object')return;Object.keys(v).forEach(function(k){if(k==='sheetId')found.push(v[k]);else if(typeof v[k]==='object')walk(v[k]);});};walk(op);
    return !found.length||found.some(function(id){return ids.indexOf(id)>=0;});
  });
}
function validatePath_(req,id){
  if(req.method!=='POST'||typeof req.body!=='string'||req.body.length>10000000||typeof req.path!=='string')fail_('BAD_REQUEST','잘못된 시트 저장 요청입니다.');
  if(id==='__create__'){if(req.path!=='/v4/spreadsheets')fail_('BAD_REQUEST','잘못된 파일 생성 요청입니다.');}
  else{
    var prefix='/v4/spreadsheets/'+id,suffix=req.path.slice(prefix.length);
    if(req.path.indexOf(prefix)!==0||!(/^(?::batchUpdate|\/values:batchUpdate|\/values\/[^?#]+:append\?valueInputOption=RAW&insertDataOption=INSERT_ROWS)$/.test(suffix)))fail_('BAD_REQUEST','허용되지 않은 구글 API 경로입니다.');
  }
  JSON.parse(req.body);
}
function googleJson_(url,token){
  var options={muteHttpExceptions:true};if(token)options.headers={Authorization:'Bearer '+token};
  var res=UrlFetchApp.fetch(url,options),status=res.getResponseCode(),text=res.getContentText();
  if(status<200||status>=300){
    var info=parse_(text)||{},oauth=url.indexOf('/tokeninfo')>=0||url.indexOf('/userinfo')>=0;
    var auth=status===401||(oauth&&status===400);
    var detail=info.error&&info.error.message||info.error_description||'';
    var why=detail?safeError_({message:detail},{accessToken:token}):'';
    fail_(auth?'AUTH_REQUIRED':'GOOGLE_API',(auth?'구글 연결이 만료되었거나 유효하지 않습니다. 같은 계정으로 다시 연결해 주세요.':'구글 시트 조회 오류')+' (HTTP '+status+')'+(why?': '+why:''),{status:status});
  }
  return JSON.parse(text);
}
function result_(id,actor){validRequestId_(id);var record=parse_(PropertiesService.getScriptProperties().getProperty(receiptKey_(actor,id)));if(!record)return {state:'missing'};if(record.expiresAt<=Date.now())return {state:'expired'};if(record.state==='done')return {state:'done',value:decode_(record.result)};return {state:record.state,error:record.error||null};}
function receiptValue_(record){if(record.state==='done')return decode_(record.result);if(record.state==='failed')fail_(record.error.code,record.error.message,record.error.details);fail_('WRITE_UNCERTAIN','이 요청은 이미 처리됐거나 결과 확인 중입니다. 시트를 다시 불러와 확인해 주세요.');}
function validRequestId_(id){if(typeof id!=='string'||!/^[-A-Za-z0-9]{20,80}$/.test(id))fail_('BAD_REQUEST','저장 요청 번호를 확인해 주세요.');}
function receiptKey_(actor,id){return 'pace-receipt:'+hash_(actor.sub+':'+id);}
function readLease_(key){return parse_(PropertiesService.getScriptProperties().getProperty(key));}
function publicLease_(lease){return lease&&lease.expiresAt>Date.now()?{ownerName:lease.ownerName,ownerEmail:lease.ownerEmail,expiresAt:lease.expiresAt,uncertain:!!lease.uncertain}:null;}
function prune_(props,now){var all=props.getProperties();Object.keys(all).forEach(function(key){if(key.indexOf('pace-receipt:')===0){var record=parse_(all[key]);if(!record||record.expiresAt<=now)props.deleteProperty(key);}});}
function hash_(text){return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,String(text))).replace(/=+$/,'');}
function encode_(value){return Utilities.base64Encode(Utilities.gzip(Utilities.newBlob(JSON.stringify(value),'application/json','receipt.json') ).getBytes());}
function decode_(value){return JSON.parse(Utilities.ungzip(Utilities.newBlob(Utilities.base64Decode(value),'application/gzip','receipt.json.gz')).getDataAsString());}
function parse_(text){try{return text?JSON.parse(text):null;}catch(e){return null;}}
function fail_(code,message,details){var error=new Error(message);error.paceCode=code;error.paceDetails=details;throw error;}
function json_(value){return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);}
// 편집기에서 한 번 실행하여 ‘명단 읽기/외부 요청’ 권한을 승인합니다. 비밀값은 출력하지 않습니다.
function setupGateway(){var users=allowedUsers_();return {version:PACE_VERSION,allowedUsers:Object.keys(users).length,clientConfigured:!!PropertiesService.getScriptProperties().getProperty('PACE_CLIENT_ID')};}

function canonical_(value){if(Array.isArray(value))return value.map(canonical_);if(value&&typeof value==='object'){var result={};Object.keys(value).sort().forEach(function(k){result[k]=canonical_(value[k]);});return result;}return value;}

// Apps Script 편집기에서 한 번 실행합니다. HTTP 요청으로 설정을 변경할 수 없습니다.
function configureGateway(){
  var p=PropertiesService.getScriptProperties();
  if(PACE_SETUP.clientId)p.setProperty('PACE_CLIENT_ID',PACE_SETUP.clientId);
  if(PACE_SETUP.accessSheetId)p.setProperty('PACE_ACCESS_SHEET_ID',PACE_SETUP.accessSheetId);
  if(PACE_SETUP.sheetIds.length)p.setProperty('PACE_ALLOWED_SHEET_IDS',PACE_SETUP.sheetIds.join(','));
  if(PACE_SETUP.emails.length)p.setProperty('PACE_ALLOWED_EMAILS',PACE_SETUP.emails.join(','));
  return setupGateway();
}
function safeError_(err,req){var text=String(err&&err.message||'알 수 없는 서버 오류');if(req&&req.accessToken)text=text.split(String(req.accessToken)).join('[인증정보 생략]');return text.replace(/https?:\/\/[^\s]+/g,'[주소 생략]').replace(/Bearer\s+[^\s]+/gi,'[인증정보 생략]').replace(/[A-Za-z0-9_=-]{60,}/g,'[긴 값 생략]').slice(0,180);}
