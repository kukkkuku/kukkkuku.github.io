// Durable report storage. Reads stay synchronous after startup hydration;
// writes resolve only after the IndexedDB transaction has committed.
const memory=new Map<string,string>()
let initialized:Promise<void>|undefined
let queue:Promise<unknown>=Promise.resolve()
function database():Promise<IDBDatabase>{return new Promise((resolve,reject)=>{const open=indexedDB.open('pace-report-storage',1);open.onupgradeneeded=()=>{open.result.createObjectStore('values');open.result.createObjectStore('legacy-backups')};open.onsuccess=()=>resolve(open.result);open.onerror=()=>reject(open.error)})}
export function initializeReportStorage():Promise<void>{
  if(initialized)return initialized
  initialized=(async()=>{
    const db=await database()
    try{
      const all=await new Promise<[IDBValidKey[],string[]]>((resolve,reject)=>{const tx=db.transaction('values','readonly'),store=tx.objectStore('values'),keys=store.getAllKeys(),values=store.getAll();tx.oncomplete=()=>resolve([keys.result,values.result]);tx.onerror=()=>reject(tx.error)})
      all[0].forEach((key,index)=>memory.set(String(key),all[1][index]))
      const legacy=Object.keys(localStorage).filter(key=>key.startsWith('work-report')).map(key=>[key,localStorage.getItem(key)!] as const)
      if(legacy.length){
        const migrated=legacy.map(([key,value])=>{
          const stored=memory.get(key)
          if(stored===undefined)return [key,value] as const
          if(key.startsWith('work-report-documents:')&&!key.endsWith(':active')){
            try{const docs=new Map<string,{id:string;updatedAt:string}>();for(const doc of [...JSON.parse(value),...JSON.parse(stored)])if(!docs.has(doc.id)||doc.updatedAt>=docs.get(doc.id)!.updatedAt)docs.set(doc.id,doc);return [key,JSON.stringify([...docs.values()])] as const}catch{/* Keep the durable copy and archive the old client copy. */}
          }
          return [key,stored] as const
        })
        await new Promise<void>((resolve,reject)=>{const tx=db.transaction(['values','legacy-backups'],'readwrite');for(const [key,value]of legacy){tx.objectStore('legacy-backups').put(value,`${Date.now()}:${key}`);}for(const [key,value]of migrated)tx.objectStore('values').put(value,key);tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error)})
        for(const [key,value]of migrated)memory.set(key,value)
        for(const [key,value]of legacy){if(localStorage.getItem(key)===value)localStorage.removeItem(key)}
      }
    }finally{db.close()}
  })().catch(error=>{initialized=undefined;throw error})
  return initialized
}
export const reportStorageGet=(key:string)=>memory.get(key)??localStorage.getItem(key)??null
export const reportStorageKeys=()=>[...new Set([...memory.keys(),...Object.keys(localStorage).filter(key=>key.startsWith('work-report'))])]
export function reportStorageWrite(entries:[string,string|null][]):Promise<void>{
  const write=queue.catch(()=>{}).then(async()=>{
    await initializeReportStorage()
    const db=await database()
    try{await new Promise<void>((resolve,reject)=>{const tx=db.transaction('values','readwrite');for(const [key,value]of entries){if(value===null)tx.objectStore('values').delete(key);else tx.objectStore('values').put(value,key)}tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error)})
      for(const [key,value]of entries){if(value===null)memory.delete(key);else memory.set(key,value);localStorage.removeItem(key)}
    }finally{db.close()}
  });queue=write;return write
}
export const reportStorageSet=(key:string,value:string)=>reportStorageWrite([[key,value]])
// Read/modify/write in one transaction so two tabs saving different documents
// cannot replace each other's saved list with an older in-memory copy.
export function reportStorageUpdate(key:string,update:(current:string|null)=>string):Promise<string>{
  const operation=queue.catch(()=>{}).then(async()=>{
    await initializeReportStorage();const db=await database()
    try{const value=await new Promise<string>((resolve,reject)=>{const tx=db.transaction('values','readwrite'),store=tx.objectStore('values'),get=store.get(key);let next='';get.onsuccess=()=>{try{next=update(get.result??null);store.put(next,key)}catch(error){tx.abort();reject(error)}};tx.oncomplete=()=>resolve(next);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error)});memory.set(key,value);localStorage.removeItem(key);return value}finally{db.close()}
  });queue=operation;return operation
}
