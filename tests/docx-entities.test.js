import test from 'node:test';
import assert from 'node:assert/strict';
import { charsFromDocxXml } from '../writer/js/wcalc.js';
const cases=[
  [
    "plain",
    "<w:t>Привет мир</w:t>",
    10
  ],
  [
    "text attribute",
    "<w:t xml:space=\"preserve\"> X </w:t>",
    3
  ],
  [
    "no text",
    "<w:p></w:p>",
    0
  ],
  [
    "predefined",
    "<w:t>&lt;&gt;&quot;&apos;&amp;</w:t>",
    5
  ],
  [
    "hex",
    "<w:t>&#x410;</w:t>",
    1
  ],
  [
    "decimal emoji",
    "<w:t>&#128512;</w:t>",
    2
  ],
  [
    "hex emoji",
    "<w:t>&#x1F600;</w:t>",
    2
  ],
  [
    "raw emoji",
    "<w:t>😀</w:t>",
    2
  ],
  [
    "normalized line breaks",
    "<w:t>а&#13;&#xA;&#x2028;б</w:t>",
    2
  ],
  [
    "tab",
    "<w:tab/>",
    1
  ],
  [
    "tab whitespace",
    "<w:tab />",
    1
  ],
  [
    "multiple runs",
    "<w:t>а</w:t><w:tab /><w:t>б</w:t>",
    3
  ],
  [
    "nested amp ref",
    "<w:t>&amp;#65;</w:t>",
    5
  ],
  [
    "nested numeric ref",
    "<w:t>&#38;lt;</w:t>",
    4
  ],
  [
    "unknown",
    "<w:t>&madeup;</w:t>",
    8
  ],
  [
    "zero",
    "<w:t>&#0;</w:t>",
    4
  ],
  [
    "surrogate",
    "<w:t>&#xD800;</w:t>",
    8
  ],
  [
    "out of range",
    "<w:t>&#1114112;</w:t>",
    10
  ],
  [
    "control",
    "<w:t>&#1;</w:t>",
    4
  ],
  [
    "invalid noncharacter",
    "<w:t>&#xFFFF;</w:t>",
    8
  ],
  [
    "valid tab charref",
    "<w:t>&#9;</w:t>",
    1
  ],
  [
    "combined",
    "<w:t>А&amp;Б</w:t><w:tab/><w:t>&#x1f600;</w:t>",
    6
  ]
];
for (const [name, xml, expected] of cases) test('DOCX: '+name, ()=>assert.equal(charsFromDocxXml(xml),expected));
