import { readFile, writeFile, readdir } from "node:fs/promises";
const names = await readdir("dist/assets");
const load = (ext) =>
  readFile("dist/assets/" + names.find((n) => n.endsWith(ext)), "utf8");
const css = await load(".css");
const js = (await load(".js")).replaceAll("</script", "<\\/script");
const page = (await readFile("dist/index.html", "utf8"))
  .replace(
    /<script type="module".*?<\/script>/,
    () => '<script type="module">' + js + "</script>",
  )
  .replace(/<link rel="stylesheet".*?>/, () => "<style>" + css + "</style>");
const notices = await readFile("THIRD-PARTY.txt","utf8");
await writeFile("dist/Gummer.html", page + "\n<!--\n" + notices + "\n-->");
