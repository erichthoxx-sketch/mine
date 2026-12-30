// The direct-access/server-clock acceptance is opt-in: run against an isolated
// localhost Firestore emulator, never the production project.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {RULES} from '../site/admin/rules.js';
import {chapterId,chapterBook,chapterQueue,chapterRelease} from '../site/house-chapters.js';

const rules=readFileSync(new URL('../firestore.rules',import.meta.url),'utf8');
test('chapter rules mirror, independent collections, owner-only queue, direct server-time gate',()=>{
  assert.equal(rules,RULES);
  assert.match(rules,/match \/site_house_roman_queue\/\{id\} \{\s*allow read: if siteOwner\(\);/);
  assert.match(rules,/match \/site_house_roman_release\/\{id\}[\s\S]*?allow get: if siteOwner\(\) \|\| \(houseOpen\(\) && resource\.data\.approved == true\s*&& resource\.data\.publishAt <= request\.time\);/);
  assert.match(rules,/allow list: if siteOwner\(\);/);
  assert.match(rules,/getAfter\(chapterReleasePath\(id\)\)\.data == request\.resource\.data/);
  assert.match(rules,/getAfter\(chapterOwnerPath\(id\)\)\.data == request\.resource\.data/);
});

test('emulator: owner pair only, anonymous future key denied, exact server-time release, closed house denied',
  {skip:!process.env.FIRESTORE_EMULATOR_HOST,timeout:120000},async()=>{
    const endpoint=process.env.FIRESTORE_EMULATOR_HOST;
    assert.match(endpoint,/^(localhost|127\.0\.0\.1):\d+$/,'isolated local emulator only');
    const [host,port]=endpoint.split(':');
    const {initializeTestEnvironment,assertSucceeds,assertFails}=await import('@firebase/rules-unit-testing');
    const {doc,getDocFromServer,getDocs,collection,setDoc,updateDoc,deleteDoc,writeBatch,Timestamp,serverTimestamp}=await import('firebase/firestore');
    const env=await initializeTestEnvironment({projectId:'demo-vysotka-chapter-timer',firestore:{host,port:Number(port),rules}});
    try{
      await env.clearFirestore();
      await env.withSecurityRulesDisabled(async ctx=>{
        const db=ctx.firestore();
        await setDoc(doc(db,'site','owner'),{uid:'author'});
        await setDoc(doc(db,'site_house_settings','main'),{visible:true,announcement:''});
      });
      const owner=env.authenticatedContext('author').firestore(),guest=env.unauthenticatedContext().firestore(),
        stranger=env.authenticatedContext('other').firestore();
      // Ask this emulator for its clock. The Node wall clock can differ from Java.
      const serverNow=async()=>{
        let millis;
        await env.withSecurityRulesDisabled(async ctx=>{
          const db=ctx.firestore(),clock=doc(db,'qa_clock','probe');
          await setDoc(clock,{at:serverTimestamp()});
          millis=(await getDocFromServer(clock)).data().at.toMillis();
        });
        assert.ok(Number.isFinite(millis));return millis;
      };
      const direct='http://'+endpoint+'/v1/projects/demo-vysotka-chapter-timer/databases/(default)/documents/';
      const directGet=id=>fetch(direct+chapterRelease+'/'+id,{cache:'no-store'});
      const fixture=(n,at)=>({book:chapterBook,ordinal:n,approved:true,publishAt:Timestamp.fromMillis(at),
        key:'A'.repeat(43)+'=',iv:'A'.repeat(16),ciphertext:'AAAA',digest:'0'.repeat(64)});
      const pair=(db,p)=>{const b=writeBatch(db);b.set(doc(db,chapterQueue,chapterId(p.ordinal)),p);
        b.set(doc(db,chapterRelease,chapterId(p.ordinal)),p);return b.commit()};
      const preliminary=fixture(2,(await serverNow())+60000);
      await assertFails(pair(stranger,preliminary));
      await assertFails(setDoc(doc(owner,chapterQueue,chapterId(2)),preliminary));
      await assertFails(setDoc(doc(owner,chapterRelease,chapterId(2)),preliminary));
      await assertFails(pair(owner,{...preliminary,approved:false}));
      await assertFails(pair(owner,fixture(2,(await serverNow())-1000)));
      const mismatch=writeBatch(owner);
      mismatch.set(doc(owner,chapterQueue,chapterId(2)),preliminary);
      mismatch.set(doc(owner,chapterRelease,chapterId(2)),{...preliminary,digest:'1'.repeat(64)});
      await assertFails(mismatch.commit());
      // Warm the emulator first; the release boundary must not expire during negative tests.
      const first=fixture(2,(await serverNow())+20000);
      await assertSucceeds(pair(owner,first));
      await assertSucceeds(getDocFromServer(doc(owner,chapterRelease,chapterId(2))));
      await assertFails(getDocFromServer(doc(stranger,chapterQueue,chapterId(2))));
      await assertFails(getDocFromServer(doc(guest,chapterQueue,chapterId(2))));
      await assertFails(getDocFromServer(doc(stranger,chapterRelease,chapterId(2))));
      await assertFails(getDocFromServer(doc(guest,chapterRelease,chapterId(2))));
      await assertFails(getDocs(collection(guest,chapterRelease)));
      assert.equal((await directGet(chapterId(2))).status,403,'direct REST future key and ciphertext denied');
      assert.equal((await fetch(direct+chapterRelease+'?pageSize=1')).status,403,'direct REST listing denied');
      await assertFails(updateDoc(doc(owner,chapterQueue,chapterId(2)),{digest:'1'.repeat(64)}));
      await assertFails(updateDoc(doc(owner,chapterRelease,chapterId(2)),{digest:'1'.repeat(64)}));
      await assertFails(deleteDoc(doc(owner,chapterQueue,chapterId(2))));
      await assertFails(deleteDoc(doc(owner,chapterRelease,chapterId(2))));
      const publicWildcard=await assertSucceeds(getDocFromServer(doc(guest,'site',chapterId(2))));
      assert.equal(publicWildcard.exists(),false,'sealed chapter is not in the public site/* namespace');
      const deadline=performance.now()+45000;
      while((await serverNow())<first.publishAt.toMillis()+250){
        if(performance.now()>deadline)throw Error('emulator clock did not cross release boundary');
        await new Promise(resolve=>setTimeout(resolve,500));
      }
      const afterGuest=env.unauthenticatedContext().firestore();
      const released=await assertSucceeds(getDocFromServer(doc(afterGuest,chapterRelease,chapterId(2))));
      assert.equal(released.data().ciphertext,first.ciphertext);
      assert.equal(released.data().key,first.key);
      const directReleased=await directGet(chapterId(2));
      assert.equal(directReleased.status,200,'direct REST unlocks exactly after emulator clock boundary');
      const body=(await directReleased.json()).fields;
      assert.equal(body.key.stringValue,first.key);assert.equal(body.ciphertext.stringValue,first.ciphertext);
      const cancel=writeBatch(owner);cancel.delete(doc(owner,chapterQueue,chapterId(2)));cancel.delete(doc(owner,chapterRelease,chapterId(2)));
      await assertFails(cancel.commit());
      await assertFails(getDocFromServer(doc(guest,chapterQueue,chapterId(2))));
      const future=fixture(3,(await serverNow())+120000);
      await assertSucceeds(pair(owner,future));
      const withdraw=writeBatch(owner);withdraw.delete(doc(owner,chapterQueue,chapterId(3)));withdraw.delete(doc(owner,chapterRelease,chapterId(3)));
      await assertSucceeds(withdraw.commit());
      assert.equal((await assertSucceeds(getDocFromServer(doc(owner,chapterQueue,chapterId(3))))).exists(),false);
      await assertFails(getDocFromServer(doc(guest,chapterRelease,chapterId(3))));
      await env.withSecurityRulesDisabled(async ctx=>setDoc(doc(ctx.firestore(),'site_house_settings','main'),{visible:false,announcement:''}));
      await assertFails(getDocFromServer(doc(guest,chapterRelease,chapterId(2))));
      assert.equal((await directGet(chapterId(2))).status,403,'direct REST closed-house denial');
    }finally{await env.cleanup()}
});
