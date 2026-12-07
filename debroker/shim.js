// Node 25+ удалил buffer.SlowBuffer, а buffer-equal-constant-time (зависимость jsonwebtoken)
// его требует. На старых версиях Node это ничего не меняет.
import buffer from "node:buffer";
if (!buffer.SlowBuffer) buffer.SlowBuffer = buffer.Buffer;
