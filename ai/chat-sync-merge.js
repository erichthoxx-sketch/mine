// Pure reconciliation layer for future cross-device chat sync.
// No network or storage writes. Absence is never interpreted as deletion.
const jsonValue=value=>JSON.parse(JSON.stringify(value));
function ordered(value){
  if(Array.isArray(value))return value.map(ordered);
  if(value!==null&&typeof value==="object")
    return Object.fromEntries(Object.keys(value).sort().map(key=>[key,ordered(value[key])]));
  return value;
}
const fingerprint=value=>JSON.stringify(ordered(jsonValue(value)));
const equal=(a,b)=>a===b||!!(a&&b&&fingerprint(a)===fingerprint(b));
function records(items){
  if(!Array.isArray(items))throw Error("Некорректный список чатов.");
  const map=new Map();
  for(const chat of items){
    if(typeof chat?.id!=="string"||!chat.id||!Array.isArray(chat.messages)||map.has(chat.id))
      throw Error("Некорректный или повторяющийся ID чата.");
    map.set(chat.id,jsonValue(chat));
  }
  return map;
}
async function conflictId(chat){
  const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(fingerprint(chat)));
  return "sync-conflict-"+Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,"0")).join("");
}
export async function reconcileChats({base=[],local=[],remote=[]}={}){
  const b=records(base),l=records(local),r=records(remote),merged=new Map(),conflicts=[],copies=[];
  for(const id of new Set([...l.keys(),...r.keys()])){
    const before=b.get(id),left=l.get(id),right=r.get(id);
    if(!left||!right){merged.set(id,left||right);continue;}
    if(equal(left,right)||equal(left,before)){merged.set(id,right);continue;}
    if(equal(right,before)){merged.set(id,left);continue;}
    // Both devices changed the same chat, or no common base is known.
    // Keep the cloud version under its original ID, and the complete local
    // version as a stable conflict copy. No timestamp-based data destruction.
    merged.set(id,right);
    const copy={...left,id:await conflictId(left),syncConflictOf:id};
    copies.push(copy);
    conflicts.push({id,copyId:copy.id});
  }
  for(const copy of copies){
    const existing=merged.get(copy.id);
    if(existing&&!equal(existing,copy))throw Error("Конфликт идентификаторов копий; данные не изменены.");
    if(!existing)merged.set(copy.id,copy);
  }
  return {chats:[...merged.values()],conflicts};
}
