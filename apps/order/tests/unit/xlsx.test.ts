import {test} from "node:test";
import assert from "node:assert/strict";
import {workbook} from "../../src/modules/report/xlsx.ts";
test("workbook stores user text as escaped inline cells, never formulas",()=>{
 const result=workbook([["=1+1","A&B <menu>",20000n]]);
 assert.equal(result.readUInt32LE(0),0x04034b50);
 const text=result.toString("utf8");
 assert.match(text,/t="inlineStr"><is><t xml:space="preserve">=1\+1/);
 assert.match(text,/A&amp;B &lt;menu&gt;/);
 assert.match(text,/<v>20000<\/v>/);
 assert.doesNotMatch(text,/<f>/);
 assert.equal(result.readUInt32LE(result.length-22),0x06054b50);
});
