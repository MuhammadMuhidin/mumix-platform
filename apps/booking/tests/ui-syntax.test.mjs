import test from 'node:test';
import assert from 'node:assert/strict';
import {readdir,readFile} from 'node:fs/promises';
import {join,relative} from 'node:path';
import {fileURLToPath} from 'node:url';
import ts from 'typescript';

const root=fileURLToPath(new URL('../src/',import.meta.url));
async function sources(dir){
 const entries=await readdir(dir,{withFileTypes:true});
 const result=[];
 for(const entry of entries){
  const path=join(dir,entry.name);
  if(entry.isDirectory())result.push(...await sources(path));
  else if(/\.(?:mjs|cjs|js|jsx|ts|tsx)$/.test(entry.name))result.push(path);
 }
 return result;
}
test('Booking sources parse and do not use blocking browser confirmations',async()=>{
 const errors=[];
 for(const path of await sources(root)){
  const name=relative(root,path),source=ts.createSourceFile(path,await readFile(path,'utf8'),ts.ScriptTarget.Latest,true);
  for(const diagnostic of (/** @type {ts.SourceFile & {parseDiagnostics: readonly ts.Diagnostic[]}} */ (source)).parseDiagnostics){
   const {line,character}=source.getLineAndCharacterOfPosition(diagnostic.start??0);
   errors.push(name+':'+(line+1)+':'+(character+1)+' '+ts.flattenDiagnosticMessageText(diagnostic.messageText,' '));
  }
  function visit(node){
   if(ts.isCallExpression(node)){
    const callee=node.expression;
    if(ts.isPropertyAccessExpression(callee)&&['window','globalThis'].includes(callee.expression.getText(source))&&['confirm','alert','prompt'].includes(callee.name.text)){
     const {line}=source.getLineAndCharacterOfPosition(node.getStart(source));errors.push(name+':'+(line+1)+' blocking browser dialog');
    }
   }
   ts.forEachChild(node,visit);
  }
  visit(source);
 }
 assert.deepEqual(errors,[]);
});
