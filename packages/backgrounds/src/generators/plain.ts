import { fillPaper, grain } from "../paint";
import { drawer } from "./drawer";

export default drawer("plain@1", (x, _p, c, r) => {
  fillPaper(x, c);
  grain(x, c, r);
});
