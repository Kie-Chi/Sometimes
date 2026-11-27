import { fillPaper, grain, rgba } from "../paint";
import { drawer } from "./drawer";

export default drawer("grain@1", (x, p, c, r) => {
  const tint = p.tint ?? c.theme.muted;
  const g = p.grid ?? 75;
  fillPaper(x, c);
  x.strokeStyle = rgba(tint, 0.12);
  x.lineWidth = 1;
  for (let gx = 36; gx <= c.w - 36; gx += g) {
    x.beginPath();
    x.moveTo(gx, 36);
    x.lineTo(gx, c.h - 36);
    x.stroke();
  }
  for (let gy = 36; gy <= c.h - 36; gy += g) {
    x.beginPath();
    x.moveTo(36, gy);
    x.lineTo(c.w - 36, gy);
    x.stroke();
  }
  grain(x, c, r);
});
