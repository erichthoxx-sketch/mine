// Узкая запись одного проверенного поля. Сравнение ожидаемой версии выполняется на сервере.
// Не изменяет рукопись, историю цен, общие настройки или другие площадки.
const fields=new Set(['platformMetaLitnet','platformMetaLitgorod']);
const stable=x=>x==null?'null':JSON.stringify(Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])));
const conflict=()=>new Error('Эта витрина изменилась в другой вкладке. Открой карточку заново и проверь актуальные данные.');
export async function savePlatformCatalog(store,id,field,record,expected,{timeoutMs=12000,expectedUid=store.user?.uid}={}){
  if(!id||!fields.has(field))throw Error('Неизвестная площадка');
  if(store.mode!=='firebase'){
    const current=store.data.books?.find(b=>String(b.id)===String(id));
    if(!current||stable(current[field])!==stable(expected)||current[field]?.checkedAt>record.checkedAt)throw conflict();
    await store.patch('books',id,{[field]:record});return;
  }
  if(!store.user||store.user.uid!==expectedUid)throw Error('Аккаунт изменился. Открой карточку заново.');
  if(!navigator.onLine||store.pending?.books)throw Error('Нет подтвержденной связи или книга еще сохраняется. Повтори после синхронизации.');
  const uid=store.user.uid,{doc,runTransaction}=store.F;
  const ref=doc(store.db,'users',uid,'books',String(id));
  let timer,timedOut=false;
  try {
    await Promise.race([
      runTransaction(store.db,async tx=>{
        if(timedOut||uid!==store.user?.uid||store.pending?.books)throw Error('Аккаунт или состояние синхронизации изменились');
        const snap=await tx.get(ref);
        if(timedOut||uid!==store.user?.uid||store.pending?.books)throw Error('Аккаунт или состояние синхронизации изменились');
        if(!snap.exists())throw Error('Книга не найдена');
        const current=snap.data()[field];
        if(stable(current)!==stable(expected)||current?.checkedAt>record.checkedAt)throw conflict();
        tx.update(ref,{[field]:record});
      },{maxAttempts:3}),
      new Promise((_,reject)=>{timer=setTimeout(()=>{timedOut=true;reject(Error('Сервер не подтвердил сохранение. Проверь карточку после синхронизации, прежде чем повторять.'));},timeoutMs);})
    ]);
    if(store.user?.uid!==expectedUid)throw Error('Аккаунт изменился во время сохранения. Проверь витрину в исходном аккаунте; в текущем успех не подтвержден.');
  } finally {clearTimeout(timer);}
}
