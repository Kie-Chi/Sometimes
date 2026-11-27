import { drawElement, fillPaper } from "../paint";
import { drawer } from "./drawer";

export default drawer("recipe@1", (x, p, c, r) => {
  fillPaper(x, c);
  p.layers.forEach((e, i) => {
    drawElement(x, e, c, r.fork(String(i)));
  });
});
