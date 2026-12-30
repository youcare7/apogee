import test from "node:test";
import assert from "node:assert/strict";
import { createZipReader } from "../../lib/extract/zipExtract.js";
import { zip } from "../helpers/zip.js";

function createInvalidZip() {
  return new Uint8Array([0, 1, 2, 3, 4]).buffer;
}

function appendToComment(archive, commentBytes) {
  const bytes = new Uint8Array(archive);
  const endOffset = bytes.length - 22;
  new DataView(bytes.buffer).setUint16(
    endOffset + 20,
    commentBytes.length,
    true,
  );
  const combined = new Uint8Array(bytes.length + commentBytes.length);
  combined.set(bytes);
  combined.set(commentBytes, bytes.length);
  return combined.buffer;
}

test("rejects an invalid ZIP archive", () => {
  assert.throws(
    () => createZipReader(createInvalidZip()),
    /corrupt or unsupported/,
  );
});

test("rejects an empty ZIP archive", () => {
  assert.throws(
    () => createZipReader(new ArrayBuffer(0)),
    /corrupt or unsupported/,
  );
});

test("skips a fake EOCD record hidden in the archive comment (#995)", () => {
  const fake = new Uint8Array(22 + 4);
  const fakeView = new DataView(fake.buffer);

  fakeView.setUint32(0, 0x06054b50, true);
  fakeView.setUint16(8, 1, true);
  fakeView.setUint16(10, 1, true);
  fakeView.setUint32(12, 0, true);
  fakeView.setUint32(16, 0, true);
  fakeView.setUint16(20, 4, true);
  fake.fill(0x78, 22);

  const archive = appendToComment(zip({ "hello.txt": "hi" }), fake);
  const reader = createZipReader(archive);

  assert.deepEqual(reader.listEntries(), ["hello.txt"]);
});

test("skips a fake EOCD record inside the archive comment that fits the file (#995)", () => {
  const original = new Uint8Array(zip({ "hello.txt": "hi" }));
  const fake = new Uint8Array(22);
  fake.set([0x50, 0x4b, 0x05, 0x06]);
  const fakeView = new DataView(fake.buffer);
  fakeView.setUint16(8, 1, true);
  fakeView.setUint16(10, 1, true);
  fakeView.setUint32(12, 0, true);
  fakeView.setUint32(16, 0, true);

  const archive = appendToComment(original.buffer, fake);
  const reader = createZipReader(archive);

  assert.deepEqual(reader.listEntries(), ["hello.txt"]);
});

test("skips an all-zero fake EOCD record appended after the archive (#995)", () => {
  const fake = new Uint8Array(22);
  new DataView(fake.buffer).setUint32(0, 0x06054b50, true);

  const archive = appendToComment(zip({ "hello.txt": "hi" }), fake);

  assert.deepEqual(createZipReader(archive).listEntries(), ["hello.txt"]);
});

test("rejects an archive claiming a central directory past the end record (#995)", () => {
  const archive = new Uint8Array(zip({ "hello.txt": "hi" }));
  const view = new DataView(archive.buffer);
  view.setUint32(archive.length - 22 + 12, 0xfffffff0, true);

  assert.throws(
    () => createZipReader(archive.buffer),
    /corrupt or unsupported/,
  );
});
