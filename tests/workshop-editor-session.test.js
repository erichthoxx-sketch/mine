import test from 'node:test';
import assert from 'node:assert/strict';
import {createDraftBuffer, completeEditorSave} from '../writer/js/editor-session.js';
test('switching chapters flushes the original draft under its original key', () => {
  const saved = new Map(), b = createDraftBuffer((key, draft) => saved.set(key, draft));
  b.stage('chapter-18',{html:'old'});
  b.stage('chapter-18',{html:'new'});
  b.stage('chapter-19',{html:'other'});
  assert.equal(saved.get('chapter-18').html,'new');
  b.flush();
  assert.equal(saved.get('chapter-19').html,'other');
});
test('acknowledging a save does not clear edits made during the write', () => {
  const s={html:'new edit',dirty:true,baseText:'old'};
  assert.equal(completeEditorSave(s,{html:'sent',text:'sent'}),false);
  assert.equal(s.html,'new edit');
  assert.equal(s.baseText,'sent');
  assert.equal(s.dirty,true);
});
test('formatting-only edits are retained during a save', () => {
  const s={html:'<b>text</b>',dirty:true};
  assert.equal(completeEditorSave(s,{html:'text',text:'text'}),false);
  assert.equal(s.html,'<b>text</b>');
});
test('a matching acknowledgement marks only the originating session clean', () => {
  const first={html:'sent',dirty:true}, second={html:'other',dirty:true};
  assert.equal(completeEditorSave(first,{html:'sent',text:'sent'}),true);
  assert.equal(first.dirty,false);
  assert.equal(second.dirty,true);
});
