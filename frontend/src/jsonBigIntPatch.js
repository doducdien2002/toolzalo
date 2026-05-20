// jsonBigIntPatch.js - không cần npm install
const _originalParse = JSON.parse;

JSON.parse = function(text, reviver) {
  if (typeof text !== "string") return _originalParse(text, reviver);
  // Replace large numbers với string trước khi parse
  const patched = text.replace(/:\s*(\d{15,})/g, ':"$1"');
  try {
    return _originalParse(patched, reviver);
  } catch {
    return _originalParse(text, reviver);
  }
};