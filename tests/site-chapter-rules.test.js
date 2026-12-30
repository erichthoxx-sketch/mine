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
  {skip:!process.env.FIRESTORE_EMULATOR_HOST,timeout:90000},async()=>{
    const endpoint=process.env.FIRESTORE_EMULATOR_HOST;
    assert.match(endpoint,/^(localhost|127\.0\.0\.1):\d+$/,'isolated local emulator only');
    const [host,port]=endpoint.split(':');
    const {initializeTestEnvironment,assertSucceeds,assertFails}=await import('@firebase/rules-unit-testing');
    const {doc,getDoc,getDocs,collection,setDoc,updateDoc,deleteDoc,writeBatch,Timestamp}=await import('firebase/firestore');
    const env=await initializeTestEnvironment({projectId:'demo-vysotka-chapter-timer',firestore:{host,port:Number(port),rules}});
    try{
      await env.clearFirestore();
      await env.withSecurityRulesDisabled(async ctx=>{
        await setDoc(doc(ctx.firestore(),'site','owner'),{uid:'author'});
        await setDoc(doc(ctx.firestore(),'site_house_settings','main'),{visible:true,announcement:''});
      });
      const owner=env.authenticatedContext('author').firestore(),guest=env.unauthenticatedContext().firestore(),
        stranger=env.authenticatedContext('other').firestore();
      const fixture=(n,at)=>({book:chapterBook,ordinal:n,approved:true,publishAt:Timestamp.fromMillis(at),
        key:'A'.repeat(43)+'=',iv:'A'.repeat(16),ciphertext:'AAAA',digest:'0'.repeat(64)});
      const pair=(db,p)=>{const b=writeBatch(db);b.set(doc(db,chapterQueue,chapterId(p.ordinal)),p);
        b.set(doc(db,chapterRelease,chapterId(p.ordinal)),p);return b.commit()};
      const preliminary=fixture(2,Date.now()+60000);
      await assertFails(pair(stranger,preliminary));
      await assertFails(setDoc(doc(owner,chapterQueue,chapterId(2)),preliminary));
      await assertFails(setDoc(doc(owner,chapterRelease,chapterId(2)),preliminary));
      await assertFails(pair(owner,{...preliminary,approved:false}));
      await assertFails(pair(owner,fixture(2,Date.now()-1000)));
      const mismatch=writeBatch(owner);
      mismatch.set(doc(owner,chapterQueue,chapterId(2)),preliminary);
      mismatch.set(doc(owner,chapterRelease,chapterId(2)),{...preliminary,digest:'1'.repeat(64)});
      await assertFails(mismatch.commit());
      // Warm the emulator first; the release boundary must not expire during negative tests.
      const first=fixture(2,Date.now()+20000);
      await assertSucceeds(pair(owner,first));
      await assertSucceeds(getDoc(doc(owner,chapterRelease,chapterId(2))));
      await assertFails(getDoc(doc(stranger,chapterQueue,chapterId(2))));
      await assertFails(getDoc(doc(guest,chapterQueue,chapterId(2))));
      await assertFails(getDoc(doc(stranger,chapterRelease,chapterId(2))));
      await assertFails(getDoc(doc(guest,chapterRelease,chapterId(2))));
      await assertFails(getDocs(collection(guest,chapterRelease)));
      await assertFails(updateDoc(doc(owner,chapterQueue,chapterId(2)),{digest:'1'.repeat(64)}));
      await assertFails(updateDoc(doc(owner,chapterRelease,chapterId(2)),{digest:'1'.repeat(64)}));
      await assertFails(deleteDoc(doc(owner,chapterQueue,chapterId(2))));
      await assertFails(deleteDoc(doc(owner,chapterRelease,chapterId(2))));
      const publicWildcard=await assertSucceeds(getDoc(doc(guest,'site',chapterId(2))));
      assert.equal(publicWildcard.exists(),false,'sealed chapter is not in the public site/* namespace');
      await new Promise(resolve=>setTimeout(resolve,Math.max(0,first.publishAt.toMillis()-Date.now()+250)));
      const released=await assertSucceeds(getDoc(doc(guest,chapterRelease,chapterId(2))));
      assert.equal(released.data().ciphertext,first.ciphertext);
      assert.equal(released.data().key,first.key);
      const cancel=writeBatch(owner);cancel.delete(doc(owner,chapterQueue,chapterId(2)));cancel.delete(doc(owner,chapterRelease,chapterId(2)));
      await assertFails(cancel.commit());
      await assertFails(getDoc(doc(guest,chapterQueue,chapterId(2))));
      const future=fixture(3,Date.now()+120000);
      await assertSucceeds(pair(owner,future));
      const withdraw=writeBatch(owner);withdraw.delete(doc(owner,chapterQueue,chapterId(3)));withdraw.delete(doc(owner,chapterRelease,chapterId(3)));
      await assertSucceeds(withdraw.commit());
      assert.equal((await assertSucceeds(getDoc(doc(owner,chapterQueue,chapterId(3))))).exists(),false);
      await assertFails(getDoc(doc(guest,chapterRelease,chapterId(3))));
      await env.withSecurityRulesDisabled(async ctx=>setDoc(doc(ctx.firestore(),'site_house_settings','main'),{visible:false,announcement:''}));
      await assertFails(getDoc(doc(guest,chapterRelease,chapterId(2))));
    }finally{await env.cleanup()}
});
