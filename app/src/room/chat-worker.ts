import * as Comlink from "comlink";
import { marked } from "marked";

// Links and raw HTML are made safe on the main thread by sanitize.ts.
// A concrete signature, since marked's generic overloads leave Comlink's wrapped return type unknown.
const render = (src: string): string => marked.parse(src, { async: false });

// Renders chat Markdown off the main thread; exported only for its type, since Comlink serves it.
export default render;
Comlink.expose(render);
