import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import { certificateColorModeSchema } from "../src/lib/certificates/color-mode.ts";
import { certificatePixels } from "../src/lib/certificates/raster.ts";
import { buildCertificatePdf } from "../src/lib/certificates/pdf.ts";
import { certificateCmykResponse, convertCertificatePngToCmyk, MAX_CERTIFICATE_PNG_BYTES } from "../src/lib/certificates/cmyk.ts";

const actor = { id: "10000000-0000-4000-8000-000000000001", role: "admin", is_active: true };
const id = "30000000-0000-4000-8000-000000000002";
const revision = "2026-12-14T03:00:00.123456Z";
const baseUrl = `https://tasmi.example.test/admin/sertifikat/${id}/warna-cmyk?paper=A4`;
function request(overrides = {}) {
  return new Request(overrides.url ?? baseUrl, { method: "POST", headers: { origin: "https://tasmi.example.test", "content-type": "image/png", "x-certificate-revision": revision, ...overrides.headers }, body: overrides.body ?? new Uint8Array([1,2,3]) });
}
function fixture(options = {}) {
  const calls = [];
  return { calls, deps: {
    actor: Object.hasOwn(options,"actor") ? options.actor : actor,
    async loadRecord(recordId) { calls.push(["load",recordId]); return { record: Object.hasOwn(options,"record") ? options.record : {status:"telah_tertasmi",updated_at:revision} }; },
    async convert(bytes,paper) { calls.push(["convert",bytes.length,paper]); if (options.fail) throw new Error("secret internal stack"); return new Uint8Array([255,216,255,217]); },
  } };
}

test("PDF colour mode accepts only RGB/CMYK canonical values",()=>{
  for (const value of ["rgb","cmyk"]) assert.equal(certificateColorModeSchema.parse(value),value);
  for (const value of [null,undefined,"RGB","CMYK","CYMK","gray",{},"cmyk "]) assert.equal(certificateColorModeSchema.safeParse(value).success,false);
});

test("real ICC conversion produces four-channel CMYK at A4/F4 300 dpi, and PDF embeds CMYK rather than RGB",async()=>{
  for (const paper of ["A4","F4"]) {
    const dimensions=certificatePixels(paper);
    const png=await sharp({create:{...dimensions,channels:3,background:"#49501f"}}).png().toBuffer();
    const jpeg=await convertCertificatePngToCmyk(png,paper);
    const metadata=await sharp(jpeg).metadata();
    assert.equal(metadata.space,"cmyk"); assert.equal(metadata.channels,4); assert.ok(metadata.icc.length>0);
    assert.equal(metadata.width,dimensions.width); assert.equal(metadata.height,dimensions.height);
    const blob=await buildCertificatePdf(jpeg,paper,"cmyk");
    const pdf=Buffer.from(await blob.arrayBuffer()).toString("latin1");
    assert.match(pdf,/\/ColorSpace \/DeviceCMYK/); assert.doesNotMatch(pdf,/\/ColorSpace \/DeviceRGB/);
    assert.match(pdf,/\/Decode \[1 0 1 0 1 0 1 0\]/); assert.match(pdf,/\/Count 1\b/);
    const rgb=Buffer.from(await (await buildCertificatePdf(png,paper,"rgb")).arrayBuffer()).toString("latin1");
    assert.match(rgb,/\/ColorSpace \/DeviceRGB/); assert.doesNotMatch(rgb,/\/ColorSpace \/DeviceCMYK/);
    const rgbJpeg=await sharp(png).jpeg().toBuffer();
    await assert.rejects(buildCertificatePdf(rgbJpeg,paper,"cmyk"),/belum berupa CMYK/);
  }
});

test("conversion rejects unsupported, oversized, corrupt and wrong-size images without silently returning RGB",async()=>{
  const png=await sharp({create:{width:10,height:10,channels:3,background:"white"}}).png().toBuffer();
  for (const bytes of [new Uint8Array(),new Uint8Array(MAX_CERTIFICATE_PNG_BYTES+1),new Uint8Array([1,2,3]),png,png.subarray(0,35)]) await assert.rejects(convertCertificatePngToCmyk(bytes,"A4"));
  await assert.rejects(convertCertificatePngToCmyk(png,"LETTER"),/Ukuran kertas/);
});

test("CMYK endpoint denies missing/Guru/inactive/forged accounts and other origins before reads/conversion",async()=>{
  for (const invalid of [null,{}, {...actor,role:"guru"},{...actor,is_active:false},{...actor,id:"fake"}]) {
    const f=fixture({actor:invalid}); const response=await certificateCmykResponse(request(),id,f.deps);
    assert.equal(response.status,invalid===null ? 401:403); assert.deepEqual(f.calls,[]);
  }
  for (const origin of ["https://evil.example.test","null",""]) {
    const f=fixture(); assert.equal((await certificateCmykResponse(request({headers:{origin}}),id,f.deps)).status,403); assert.deepEqual(f.calls,[]);
  }
});

test("CMYK endpoint checks paper, MIME, record verification and exact revision before conversion",async()=>{
  for (const req of [request({url:baseUrl.replace("A4","A3")}),request({url:`${baseUrl}&paper=F4`}),request({headers:{"content-type":"image/svg+xml"}}),request({headers:{"x-certificate-revision":"today"}})]) {
    const f=fixture(); assert.equal((await certificateCmykResponse(req,id,f.deps)).status,400); assert.deepEqual(f.calls,[]);
  }
  for (const record of [null,{status:"pending",updated_at:revision},{status:"telah_tertasmi",updated_at:"2026-12-14T04:00:00Z"}]) {
    const f=fixture({record}); assert.equal((await certificateCmykResponse(request(),id,f.deps)).status,409); assert.equal(f.calls.length,1);
  }
  const f=fixture(); assert.equal((await certificateCmykResponse(request(),"bad",f.deps)).status,400); assert.deepEqual(f.calls,[]);
});

test("CMYK endpoint bounds actual streamed body, returns private binary output and sanitizes failures",async()=>{
  for (const oversized of [request({body:new Uint8Array(MAX_CERTIFICATE_PNG_BYTES+1)}),request({headers:{"content-length":String(MAX_CERTIFICATE_PNG_BYTES+1)}})]) {
    const f=fixture(); assert.equal((await certificateCmykResponse(oversized,id,f.deps)).status,413); assert.equal(f.calls.length,1);
  }
  const f=fixture(); const response=await certificateCmykResponse(request(),id,f.deps);
  assert.equal(response.status,200); assert.equal(response.headers.get("content-type"),"image/jpeg"); assert.match(response.headers.get("cache-control"),/no-store/); assert.equal(response.headers.get("vary"),"Cookie");
  assert.deepEqual([...new Uint8Array(await response.arrayBuffer())],[255,216,255,217]); assert.deepEqual(f.calls,[["load",id],["convert",3,"A4"]]);
  const failed=await certificateCmykResponse(request(),id,fixture({fail:true}).deps); assert.equal(failed.status,503); assert.doesNotMatch(await failed.text(),/secret/);
});
