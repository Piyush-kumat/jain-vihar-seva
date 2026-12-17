import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { parseSync, traverse } from '@babel/core';

test('mobile modules have no undeclared references', () => {
  const files = ['App.js'];
  for (const dir of ['screens', 'store', 'components']) {
    for (const file of readdirSync('src/' + dir)) {
      if (file.endsWith('.js')) files.push('src/' + dir + '/' + file);
    }
  }
  for (const filename of files) {
    const tree = parseSync(readFileSync(filename, 'utf8'), {
      filename, configFile: false, babelrc: false, parserOpts: { plugins: ['jsx'] },
    });
    traverse(tree, { Program(path) {
      assert.deepEqual(Object.keys(path.scope.globals).filter(k => !(k in globalThis) && k !== '__DEV__'), [], filename);
    } });
  }
});
