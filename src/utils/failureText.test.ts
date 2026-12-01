import assert from 'node:assert/strict';
import test from 'node:test';
import { failureText } from './failureText';

test('only the Japanese guidance is shown; raw errors and internal codes fall back', () => {
  assert.equal(failureText({ detail: 'メモに更新があります。' }, '保存できませんでした。'), 'メモに更新があります。');
  assert.equal(failureText({ detail: 'injected setItem failure' }, '保存できませんでした。'), '保存できませんでした。');
  assert.equal(failureText({ detail: 'missing_seed' }, '保存できませんでした。'), '保存できませんでした。');
  assert.equal(failureText({}, '保存できませんでした。'), '保存できませんでした。');
});
