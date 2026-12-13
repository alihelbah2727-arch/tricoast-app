// Stub for npm:spark-md5 backed by node:crypto (same hex output).
import { createHash } from 'node:crypto';
const md5 = (data) => createHash('md5').update(data).digest('hex');
function SparkMD5() {
  const chunks = [];
  this.append = (s) => { chunks.push(Buffer.from(String(s), 'utf8')); return this; };
  this.end = () => md5(Buffer.concat(chunks));
}
SparkMD5.hash = (str) => md5(Buffer.from(String(str), 'utf8'));
SparkMD5.ArrayBuffer = function ArrayBufferMD5() {
  const chunks = [];
  this.append = (buf) => { chunks.push(Buffer.from(buf)); return this; };
  this.end = () => md5(Buffer.concat(chunks));
};
SparkMD5.ArrayBuffer.hash = (buf) => md5(Buffer.from(buf));
export default SparkMD5;
