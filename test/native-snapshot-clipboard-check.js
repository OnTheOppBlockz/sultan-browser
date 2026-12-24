'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const {assertDisposableRunner,assertBitmap,validatedPng}=require('./native-snapshot-clipboard');
const env={GITHUB_ACTIONS:'true',RUNNER_ENVIRONMENT:'github-hosted',SULTAN_TEST_NATIVE_CLIPBOARD:'1'};
test('clipboard test explicitly opts into hosted Windows CI, rejects local and self-hosted runs',()=>{
  assert.doesNotThrow(()=>assertDisposableRunner('win32',env));
  assert.throws(()=>assertDisposableRunner('linux',env));
  for(const key of Object.keys(env))assert.throws(()=>assertDisposableRunner('win32',{...env,[key]:undefined}));
  assert.throws(()=>assertDisposableRunner('win32',{...env,RUNNER_ENVIRONMENT:'self-hosted'}));
});
test('image readback must carry actual PNG signature and minimum header',()=>{
  const header=Buffer.alloc(24);Buffer.from([137,80,78,71,13,10,26,10]).copy(header);
  assert.deepEqual(validatedPng(header.toString('base64')),header);
  assert.throws(()=>validatedPng('NO_IMAGE'));
  assert.throws(()=>validatedPng(Buffer.alloc(24).toString('base64')));
  assert.throws(()=>validatedPng(header.subarray(0,8).toString('base64')));
});
test('exact bitmap comparison catches stale, resized and single-channel changes',()=>{
  const expected={width:16,height:12,hash:'a'.repeat(64)};
  assert.doesNotThrow(()=>assertBitmap(expected,{...expected}));
  assert.throws(()=>assertBitmap(expected,{...expected,width:15}));
  assert.throws(()=>assertBitmap(expected,{...expected,height:13}));
  assert.throws(()=>assertBitmap(expected,{...expected,hash:'a'.repeat(63)+'b'}));
  assert.throws(()=>assertBitmap({...expected,width:0},{...expected,width:0}));
});
