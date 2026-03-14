const fs = require("fs");
const b64 = fs.readFileSync("P:/Claude/OTK/_b64.txt", "utf8").trim();
const content = Buffer.from(b64, "base64").toString("utf8");
fs.writeFileSync("P:/Claude/OTK/js/views/analytics.js", content);
console.log("Written " + content.length + " bytes");
