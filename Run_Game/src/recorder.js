(function (global) {
  "use strict";

  // ---------------------------------------------------------------------------
  // Pure JavaScript In-Browser Progressive MP4 Remuxer & Duration Fixer
  // Converts MediaRecorder fMP4 into YouTube-compliant Progressive MP4
  // ---------------------------------------------------------------------------
  class MP4BoxWriter {
    constructor() {
      this.chunks = [];
      this.totalLen = 0;
    }
    write(u8) {
      this.chunks.push(u8);
      this.totalLen += u8.byteLength;
    }
    writeU32(val) {
      const b = new Uint8Array(4);
      new DataView(b.buffer).setUint32(0, val, false);
      this.write(b);
    }
    writeU16(val) {
      const b = new Uint8Array(2);
      new DataView(b.buffer).setUint16(0, val, false);
      this.write(b);
    }
    writeU8(val) {
      this.write(new Uint8Array([val]));
    }
    writeBox(type, payloadU8) {
      const sz = 8 + payloadU8.byteLength;
      this.writeU32(sz);
      const typeU8 = new Uint8Array(4);
      for (let i = 0; i < 4; i++) typeU8[i] = type.charCodeAt(i);
      this.write(typeU8);
      this.write(payloadU8);
    }
    getBytes() {
      const out = new Uint8Array(this.totalLen);
      let off = 0;
      for (const c of this.chunks) {
        out.set(c, off);
        off += c.byteLength;
      }
      return out;
    }
  }

  function remuxFMP4ToProgressive(arrayBuffer, targetWidth, targetHeight) {
    const data = new Uint8Array(arrayBuffer);
    const view = new DataView(arrayBuffer);
    const totalLen = data.byteLength;

    function listBoxes(buf, start, end) {
      const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
      const out = [];
      let p = start;
      while (p + 8 <= end) {
        let sz = dv.getUint32(p, false);
        const bt = String.fromCharCode(buf[p + 4], buf[p + 5], buf[p + 6], buf[p + 7]);
        let hdr = 8;
        if (sz === 1 && p + 16 <= end) {
          sz = Number(dv.getBigUint64(p + 8, false));
          hdr = 16;
        } else if (sz === 0) {
          sz = end - p;
        }
        if (sz < hdr || p + sz > end) break;
        out.push({ type: bt, offset: p, size: sz, headerLen: hdr, end: p + sz });
        p += sz;
      }
      return out;
    }

    function findBox(buf, start, end, type) {
      return listBoxes(buf, start, end).find((b) => b.type === type) || null;
    }

    const topBoxes = listBoxes(data, 0, totalLen);
    const moovBox = topBoxes.find((b) => b.type === "moov");
    if (!moovBox) return arrayBuffer;

    const moovChildren = listBoxes(data, moovBox.offset + moovBox.headerLen, moovBox.end);
    let videoTrackId = null;
    let audioTrackId = null;
    let videoTimescale = 30000;
    let audioTimescale = 48000;
    let vStsdEntry = null;
    let aStsdEntry = null;
    let w = targetWidth || 1080;
    let h = targetHeight || 1920;

    for (const trak of moovChildren.filter((b) => b.type === "trak")) {
      const tkhd = findBox(data, trak.offset + 8, trak.end, "tkhd");
      const mdia = findBox(data, trak.offset + 8, trak.end, "mdia");
      if (!tkhd || !mdia) continue;
      const tkVer = data[tkhd.offset + 8];
      const trackId = view.getUint32(tkVer === 0 ? tkhd.offset + 20 : tkhd.offset + 28, false);
      const mdhd = findBox(data, mdia.offset + 8, mdia.end, "mdhd");
      const hdlr = findBox(data, mdia.offset + 8, mdia.end, "hdlr");
      const minf = findBox(data, mdia.offset + 8, mdia.end, "minf");
      if (!mdhd || !hdlr || !minf) continue;

      const mdVer = data[mdhd.offset + 8];
      const ts = view.getUint32(mdVer === 0 ? mdhd.offset + 20 : mdhd.offset + 28, false) || 30000;
      const hdlrType = String.fromCharCode(
        data[hdlr.offset + 16],
        data[hdlr.offset + 17],
        data[hdlr.offset + 18],
        data[hdlr.offset + 19]
      );
      const stbl = findBox(data, minf.offset + 8, minf.end, "stbl");
      const stsd = stbl ? findBox(data, stbl.offset + 8, stbl.end, "stsd") : null;
      let firstStsdEntry = null;
      if (stsd && stsd.size > 24) {
        const entryOff = stsd.offset + 16;
        const entrySz = view.getUint32(entryOff, false);
        if (entrySz >= 8 && entryOff + entrySz <= stsd.end) {
          firstStsdEntry = data.slice(entryOff, entryOff + entrySz);
        }
      }

      if (hdlrType === "vide") {
        videoTrackId = trackId;
        videoTimescale = ts;
        vStsdEntry = firstStsdEntry;
        const offW = tkVer === 0 ? tkhd.offset + 84 : tkhd.offset + 96;
        const parsedW = view.getUint32(offW, false) >> 16;
        const parsedH = view.getUint32(offW + 4, false) >> 16;
        if (parsedW > 0 && parsedH > 0 && parsedW <= 7680) {
          w = parsedW;
          h = parsedH;
        }
      } else if (hdlrType === "soun") {
        audioTrackId = trackId;
        audioTimescale = ts;
        aStsdEntry = firstStsdEntry;
      }
    }

    if (videoTrackId === null || !vStsdEntry) return arrayBuffer;

    const trexDefaults = {};
    const mvex = moovChildren.find((b) => b.type === "mvex");
    if (mvex) {
      for (const trex of listBoxes(data, mvex.offset + 8, mvex.end).filter((b) => b.type === "trex")) {
        const tid = view.getUint32(trex.offset + 12, false);
        trexDefaults[tid] = {
          defDur: view.getUint32(trex.offset + 20, false),
          defSize: view.getUint32(trex.offset + 24, false),
          defFlags: view.getUint32(trex.offset + 28, false)
        };
      }
    }

    const rawVSamples = [];
    const rawASamples = [];
    const moofTfdts = [];
    let runningVDts = 0;
    let runningADts = 0;

    for (let bIdx = 0; bIdx < topBoxes.length; bIdx++) {
      const moof = topBoxes[bIdx];
      if (moof.type !== "moof") continue;
      let mdat = null;
      for (let k = bIdx + 1; k < topBoxes.length; k++) {
        if (topBoxes[k].type === "mdat") { mdat = topBoxes[k]; break; }
        if (topBoxes[k].type === "moof") break;
      }
      if (!mdat) continue;
      let runningMdatPos = mdat.offset + mdat.headerLen;
      let moofVTfdt = null;
      let moofATfdt = null;

      for (const traf of listBoxes(data, moof.offset + moof.headerLen, moof.end).filter((b) => b.type === "traf")) {
        const tfhd = findBox(data, traf.offset + 8, traf.end, "tfhd");
        if (!tfhd) continue;
        const tfhdFlags = (data[tfhd.offset + 9] << 16) | (data[tfhd.offset + 10] << 8) | data[tfhd.offset + 11];
        const trackId = view.getUint32(tfhd.offset + 12, false);
        let tfhdPtr = tfhd.offset + 16;
        let baseDataOffset = null;
        if (tfhdFlags & 0x01) { baseDataOffset = Number(view.getBigUint64(tfhdPtr, false)); tfhdPtr += 8; }
        else if (tfhdFlags & 0x020000) { baseDataOffset = moof.offset; }
        if (tfhdFlags & 0x02) tfhdPtr += 4;
        const trex = trexDefaults[trackId] || { defDur: 0, defSize: 0, defFlags: 0 };
        const defDuration = (tfhdFlags & 0x08) ? view.getUint32(tfhdPtr, false) : trex.defDur;
        if (tfhdFlags & 0x08) tfhdPtr += 4;
        const defSize = (tfhdFlags & 0x10) ? view.getUint32(tfhdPtr, false) : trex.defSize;
        if (tfhdFlags & 0x10) tfhdPtr += 4;
        const defFlags = (tfhdFlags & 0x20) ? view.getUint32(tfhdPtr, false) : trex.defFlags;

        const tfdt = findBox(data, traf.offset + 8, traf.end, "tfdt");
        let hasTfdt = false;
        let tfdtVal = 0;
        if (tfdt && tfdt.size >= 16) {
          const tfdtVer = data[tfdt.offset + 8];
          if (tfdtVer === 1 && tfdt.size >= 20) {
            tfdtVal = Number(view.getBigUint64(tfdt.offset + 12, false));
            hasTfdt = true;
          } else {
            tfdtVal = view.getUint32(tfdt.offset + 12, false);
            hasTfdt = true;
          }
        }
        if (hasTfdt) {
          if (trackId === videoTrackId) moofVTfdt = tfdtVal;
          else if (audioTrackId !== null && trackId === audioTrackId) moofATfdt = tfdtVal;
        }

        let curDts = hasTfdt
          ? tfdtVal
          : (trackId === videoTrackId ? runningVDts : runningADts);

        for (const trun of listBoxes(data, traf.offset + 8, traf.end).filter((b) => b.type === "trun")) {
          const ver = data[trun.offset + 8];
          const flags = (data[trun.offset + 9] << 16) | (data[trun.offset + 10] << 8) | data[trun.offset + 11];
          const sCount = view.getUint32(trun.offset + 12, false);
          let ptr = trun.offset + 16;
          let dataOffset = null;
          if (flags & 0x01) { dataOffset = view.getInt32(ptr, false); ptr += 4; }
          let firstFlags = defFlags;
          if (flags & 0x04) { firstFlags = view.getUint32(ptr, false); ptr += 4; }

          let curPos = dataOffset !== null
            ? (baseDataOffset !== null ? baseDataOffset : moof.offset) + dataOffset
            : runningMdatPos;

          for (let s = 0; s < sCount; s++) {
            const dur = (flags & 0x100) ? (() => { const v = view.getUint32(ptr, false); ptr += 4; return v; })() : defDuration;
            const sz = (flags & 0x200) ? (() => { const v = view.getUint32(ptr, false); ptr += 4; return v; })() : defSize;
            const sFlags = (flags & 0x400) ? (() => { const v = view.getUint32(ptr, false); ptr += 4; return v; })() : (s === 0 ? firstFlags : defFlags);
            let ctsOff = 0;
            if (flags & 0x800) {
              ctsOff = ver === 0 ? view.getUint32(ptr, false) : view.getInt32(ptr, false);
              ptr += 4;
            }
            if (curPos < 0 || curPos + sz > totalLen) break;

            const sData = data.subarray(curPos, curPos + sz);
            curPos += sz;

            if (trackId === videoTrackId) {
              const fallbackDur = dur > 0 ? dur : Math.round(videoTimescale / 60);
              const isNonSync = (sFlags >> 16) & 1;
              rawVSamples.push({
                data: sData,
                rawDts: curDts,
                dur: fallbackDur,
                isSync: !isNonSync,
                ctsOff
              });
              curDts += fallbackDur;
              runningVDts = curDts;
            } else if (audioTrackId !== null && trackId === audioTrackId) {
              const fallbackDur = dur > 0 ? dur : 1024;
              rawASamples.push({
                data: sData,
                rawDts: curDts,
                dur: fallbackDur
              });
              curDts += fallbackDur;
              runningADts = curDts;
            }
          }
          runningMdatPos = Math.max(runningMdatPos, curPos);
        }
      }
      if (moofVTfdt !== null || moofATfdt !== null) {
        moofTfdts.push({ vTfdt: moofVTfdt, aTfdt: moofATfdt });
      }
    }

    if (!rawVSamples.length) return arrayBuffer;

    // Measure startup A/V skew from moof[1..N] tfdt anchors (MediaRecorder often delays Audio moof 1 while labeling tfdt=0)
    let audioStartOffsetSec = 0;
    if (moofTfdts.length >= 2) {
      const diffs = [];
      for (let m = 1; m < moofTfdts.length; m++) {
        const pair = moofTfdts[m];
        if (pair.vTfdt !== null && pair.aTfdt !== null) {
          diffs.push((pair.vTfdt / videoTimescale) - (pair.aTfdt / audioTimescale));
        }
      }
      if (diffs.length) {
        diffs.sort((a, b) => a - b);
        audioStartOffsetSec = diffs[Math.floor(diffs.length / 2)];
      }
    }

    // Normalize video sample durations against tfdt anchors with strictly monotonic DTS
    const minVTick = Math.max(1, Math.round(videoTimescale / 90));
    const vSamples = [];
    const vDurations = [];
    const vSync = [];
    const vCtsOffsets = [];
    let hasCts = false;
    let cumVDts = 0;
    for (let i = 0; i < rawVSamples.length; i++) {
      const cur = rawVSamples[i];
      const nextTarget = (i + 1 < rawVSamples.length)
        ? rawVSamples[i + 1].rawDts
        : (cur.rawDts + cur.dur);
      let d = Math.round(nextTarget - cumVDts);
      if (d < minVTick) d = minVTick;
      vSamples.push(cur.data);
      vDurations.push(d);
      if (cur.ctsOff) hasCts = true;
      vCtsOffsets.push(cur.ctsOff || 0);
      if (cur.isSync || i === 0) {
        vSync.push(i + 1);
      }
      cumVDts += d;
    }

    // Normalize audio samples, compensate Chrome's Audio moof-1 startup offset, and align tail cleanly
    const aSamples = [];
    const aDurations = [];
    const vEndSecRaw = cumVDts / videoTimescale;
    let cumADts = 0;
    const maxATailTicks = Math.round((vEndSecRaw + 0.060) * audioTimescale);

    let aChannels = 2;
    if (aStsdEntry && aStsdEntry.byteLength >= 26) {
      const ch = (aStsdEntry[24] << 8) | aStsdEntry[25];
      if (ch === 1 || ch === 2) aChannels = ch;
    }
    const silentAacFrame = aChannels === 1
      ? new Uint8Array([0x01, 0x40, 0x22, 0x80, 0xa3, 0x41, 0xa4])
      : new Uint8Array([0x21, 0x10, 0x00, 0x00, 0x00, 0x1c]);

    let aStartIndex = 0;
    if (rawASamples.length > 0 && audioStartOffsetSec > 0.030) {
      const padFrames = Math.min(200, Math.round((audioStartOffsetSec * audioTimescale) / 1024));
      for (let p = 0; p < padFrames; p++) {
        aSamples.push(silentAacFrame);
        aDurations.push(1024);
        cumADts += 1024;
      }
    } else if (rawASamples.length > 2 && audioStartOffsetSec < -0.030) {
      aStartIndex = Math.min(rawASamples.length - 1, Math.round((-audioStartOffsetSec * audioTimescale) / 1024));
    }

    for (let i = aStartIndex; i < rawASamples.length; i++) {
      const cur = rawASamples[i];
      const d = cur.dur >= 256 ? cur.dur : 1024;
      if (vEndSecRaw >= 1.0 && aSamples.length > 0 && cumADts + d > maxATailTicks) {
        break;
      }
      aSamples.push(cur.data);
      aDurations.push(d);
      cumADts += d;
    }

    // Match last video frame duration gently if audio still ends slightly later (<= 120ms)
    if (aSamples.length > 0 && cumADts > 0) {
      const aEndSec = cumADts / audioTimescale;
      const diffTicks = Math.round((aEndSec - cumVDts / videoTimescale) * videoTimescale);
      if (diffTicks > 0 && diffTicks <= Math.round(videoTimescale * 0.12)) {
        vDurations[vDurations.length - 1] += diffTicks;
        cumVDts += diffTicks;
      }
    }

    const movieTimescale = 1000;
    const totalVDur = vDurations.reduce((a, b) => a + b, 0);
    const vDurMs = Math.max(1, Math.round((totalVDur * 1000) / videoTimescale));
    const totalADur = aDurations.reduce((a, b) => a + b, 0);
    const aDurMs = aDurations.length ? Math.max(1, Math.round((totalADur * 1000) / audioTimescale)) : vDurMs;
    const movieDurMs = Math.max(vDurMs, aDurMs);

    const ftypBw = new MP4BoxWriter();
    ftypBw.writeBox("ftyp", new Uint8Array([
      0x69, 0x73, 0x6f, 0x6d, 0x00, 0x00, 0x02, 0x00,
      0x69, 0x73, 0x6f, 0x6d, 0x69, 0x73, 0x6f, 0x36,
      0x6d, 0x70, 0x34, 0x31, 0x61, 0x76, 0x63, 0x31
    ]));
    const ftypBytes = ftypBw.getBytes();

    // Time-interleave video & audio into ~0.50s chunks inside mdat
    const vTimes = new Float64Array(vSamples.length);
    {
      let acc = 0;
      for (let i = 0; i < vSamples.length; i++) {
        vTimes[i] = acc / videoTimescale;
        acc += vDurations[i];
      }
    }
    const aTimes = new Float64Array(aSamples.length);
    {
      let acc = 0;
      for (let i = 0; i < aSamples.length; i++) {
        aTimes[i] = acc / audioTimescale;
        acc += aDurations[i];
      }
    }

    const mdatSlices = [];
    const vChunkEntries = [];
    const aChunkEntries = [];
    let mdatPayloadLen = 0;
    let vi = 0;
    let ai = 0;
    let sliceLimitSec = 0.5;
    while (vi < vSamples.length || ai < aSamples.length) {
      if (vi < vSamples.length) {
        const startVi = vi;
        while (vi < vSamples.length && (vTimes[vi] < sliceLimitSec || ai >= aSamples.length)) {
          vi++;
        }
        if (vi === startVi && vi < vSamples.length) vi++;
        let chunkBytes = 0;
        const relOffset = mdatPayloadLen;
        for (let k = startVi; k < vi; k++) {
          mdatSlices.push(vSamples[k]);
          chunkBytes += vSamples[k].byteLength;
        }
        vChunkEntries.push({ count: vi - startVi, relOffset });
        mdatPayloadLen += chunkBytes;
      }
      if (ai < aSamples.length) {
        const startAi = ai;
        while (ai < aSamples.length && (aTimes[ai] < sliceLimitSec || vi >= vSamples.length)) {
          ai++;
        }
        if (ai === startAi && ai < aSamples.length) ai++;
        let chunkBytes = 0;
        const relOffset = mdatPayloadLen;
        for (let k = startAi; k < ai; k++) {
          mdatSlices.push(aSamples[k]);
          chunkBytes += aSamples[k].byteLength;
        }
        aChunkEntries.push({ count: ai - startAi, relOffset });
        mdatPayloadLen += chunkBytes;
      }
      sliceLimitSec += 0.5;
    }

    function buildSttsBytes(durations) {
      const sttsEntries = [];
      if (durations.length) {
        let curD = durations[0];
        let curC = 1;
        for (let j = 1; j < durations.length; j++) {
          if (durations[j] === curD) curC++;
          else { sttsEntries.push([curC, curD]); curD = durations[j]; curC = 1; }
        }
        sttsEntries.push([curC, curD]);
      }
      const bw = new MP4BoxWriter();
      bw.writeU8(0); bw.write(new Uint8Array(3));
      bw.writeU32(sttsEntries.length);
      for (const [c, d] of sttsEntries) { bw.writeU32(c); bw.writeU32(d); }
      return bw.getBytes();
    }

    function buildCttsBytes(offsets) {
      const entries = [];
      let hasNeg = false;
      if (offsets.length) {
        let curO = offsets[0];
        let curC = 1;
        if (curO < 0) hasNeg = true;
        for (let j = 1; j < offsets.length; j++) {
          if (offsets[j] < 0) hasNeg = true;
          if (offsets[j] === curO) curC++;
          else { entries.push([curC, curO]); curO = offsets[j]; curC = 1; }
        }
        entries.push([curC, curO]);
      }
      const bw = new MP4BoxWriter();
      bw.writeU8(hasNeg ? 1 : 0); bw.write(new Uint8Array(3));
      bw.writeU32(entries.length);
      for (const [c, o] of entries) {
        bw.writeU32(c);
        const b = new Uint8Array(4);
        const dvC = new DataView(b.buffer);
        if (hasNeg) dvC.setInt32(0, o, false);
        else dvC.setUint32(0, o >>> 0, false);
        bw.write(b);
      }
      return bw.getBytes();
    }

    function appendChunkBoxes(stblBw, entries, samples, mdatDataOffset) {
      const stscRuns = [];
      for (let idx = 0; idx < entries.length; idx++) {
        const cnt = entries[idx].count;
        if (!stscRuns.length || stscRuns[stscRuns.length - 1].cnt !== cnt) {
          stscRuns.push({ firstChunk: idx + 1, cnt });
        }
      }
      const stscBw = new MP4BoxWriter();
      stscBw.writeU8(0); stscBw.write(new Uint8Array(3));
      stscBw.writeU32(stscRuns.length);
      for (const run of stscRuns) {
        stscBw.writeU32(run.firstChunk);
        stscBw.writeU32(run.cnt);
        stscBw.writeU32(1);
      }
      stblBw.writeBox("stsc", stscBw.getBytes());

      const stszBw = new MP4BoxWriter();
      stszBw.writeU8(0); stszBw.write(new Uint8Array(3));
      stszBw.writeU32(0); stszBw.writeU32(samples.length);
      for (const s of samples) stszBw.writeU32(s.byteLength);
      stblBw.writeBox("stsz", stszBw.getBytes());

      const stcoBw = new MP4BoxWriter();
      stcoBw.writeU8(0); stcoBw.write(new Uint8Array(3));
      stcoBw.writeU32(entries.length);
      for (const entry of entries) stcoBw.writeU32(mdatDataOffset + entry.relOffset);
      stblBw.writeBox("stco", stcoBw.getBytes());
    }

    function buildMoov(mdatDataOffset) {
      const moovBw = new MP4BoxWriter();

      const mvhdBw = new MP4BoxWriter();
      mvhdBw.writeU8(0); mvhdBw.write(new Uint8Array(3));
      mvhdBw.writeU32(0); mvhdBw.writeU32(0);
      mvhdBw.writeU32(movieTimescale); mvhdBw.writeU32(movieDurMs);
      mvhdBw.writeU32(0x00010000); mvhdBw.writeU16(0x0100);
      mvhdBw.write(new Uint8Array(10));
      const matrix = new Uint8Array(36);
      const dvM = new DataView(matrix.buffer);
      dvM.setUint32(0, 0x00010000, false);
      dvM.setUint32(16, 0x00010000, false);
      dvM.setUint32(32, 0x40000000, false);
      mvhdBw.write(matrix);
      mvhdBw.write(new Uint8Array(24));
      mvhdBw.writeU32(3);
      moovBw.writeBox("mvhd", mvhdBw.getBytes());

      // Video Track
      const vTrakBw = new MP4BoxWriter();
      const tkhdBw = new MP4BoxWriter();
      tkhdBw.writeU8(0); tkhdBw.write(new Uint8Array([0, 0, 7]));
      tkhdBw.writeU32(0); tkhdBw.writeU32(0);
      tkhdBw.writeU32(1); tkhdBw.writeU32(0);
      tkhdBw.writeU32(vDurMs);
      tkhdBw.write(new Uint8Array(8));
      tkhdBw.writeU16(0); tkhdBw.writeU16(0); tkhdBw.writeU16(0); tkhdBw.writeU16(0);
      tkhdBw.write(matrix);
      tkhdBw.writeU32(w << 16); tkhdBw.writeU32(h << 16);
      vTrakBw.writeBox("tkhd", tkhdBw.getBytes());

      const vMdiaBw = new MP4BoxWriter();
      const mdhdBw = new MP4BoxWriter();
      mdhdBw.writeU8(0); mdhdBw.write(new Uint8Array(3));
      mdhdBw.writeU32(0); mdhdBw.writeU32(0);
      mdhdBw.writeU32(videoTimescale); mdhdBw.writeU32(totalVDur);
      mdhdBw.writeU16(0x55c4); mdhdBw.writeU16(0);
      vMdiaBw.writeBox("mdhd", mdhdBw.getBytes());

      const hdlrBw = new MP4BoxWriter();
      hdlrBw.writeU8(0); hdlrBw.write(new Uint8Array(3));
      hdlrBw.writeU32(0);
      hdlrBw.write(new Uint8Array([0x76, 0x69, 0x64, 0x65]));
      hdlrBw.write(new Uint8Array(12));
      hdlrBw.write(new Uint8Array([86, 105, 100, 101, 111, 72, 97, 110, 100, 108, 101, 114, 0]));
      vMdiaBw.writeBox("hdlr", hdlrBw.getBytes());

      const minfBw = new MP4BoxWriter();
      const vmhdBw = new MP4BoxWriter();
      vmhdBw.writeU8(0); vmhdBw.write(new Uint8Array([0, 0, 1]));
      vmhdBw.writeU16(0); vmhdBw.write(new Uint8Array(6));
      minfBw.writeBox("vmhd", vmhdBw.getBytes());

      const dinfBw = new MP4BoxWriter();
      const drefPayload = new MP4BoxWriter();
      drefPayload.writeU8(0); drefPayload.write(new Uint8Array(3));
      drefPayload.writeU32(1);
      drefPayload.writeBox("url ", new Uint8Array([0, 0, 0, 1]));
      dinfBw.writeBox("dref", drefPayload.getBytes());
      minfBw.writeBox("dinf", dinfBw.getBytes());

      const stblBw = new MP4BoxWriter();
      const stsdBw = new MP4BoxWriter();
      stsdBw.writeU8(0); stsdBw.write(new Uint8Array(3));
      stsdBw.writeU32(1); stsdBw.write(vStsdEntry);
      stblBw.writeBox("stsd", stsdBw.getBytes());
      stblBw.writeBox("stts", buildSttsBytes(vDurations));

      const stssBw = new MP4BoxWriter();
      stssBw.writeU8(0); stssBw.write(new Uint8Array(3));
      stssBw.writeU32(vSync.length || 1);
      for (const idx of (vSync.length ? vSync : [1])) stssBw.writeU32(idx);
      stblBw.writeBox("stss", stssBw.getBytes());

      if (hasCts) {
        stblBw.writeBox("ctts", buildCttsBytes(vCtsOffsets));
      }

      appendChunkBoxes(stblBw, vChunkEntries, vSamples, mdatDataOffset);

      minfBw.writeBox("stbl", stblBw.getBytes());
      vMdiaBw.writeBox("minf", minfBw.getBytes());
      vTrakBw.writeBox("mdia", vMdiaBw.getBytes());
      moovBw.writeBox("trak", vTrakBw.getBytes());

      // Audio Track
      if (aSamples.length && aStsdEntry) {
        const aTrakBw = new MP4BoxWriter();
        const aTkhdBw = new MP4BoxWriter();
        aTkhdBw.writeU8(0); aTkhdBw.write(new Uint8Array([0, 0, 7]));
        aTkhdBw.writeU32(0); aTkhdBw.writeU32(0);
        aTkhdBw.writeU32(2); aTkhdBw.writeU32(0);
        aTkhdBw.writeU32(aDurMs);
        aTkhdBw.write(new Uint8Array(8));
        aTkhdBw.writeU16(0); aTkhdBw.writeU16(0);
        aTkhdBw.writeU16(0x0100); aTkhdBw.writeU16(0);
        aTkhdBw.write(matrix);
        aTkhdBw.writeU32(0); aTkhdBw.writeU32(0);
        aTrakBw.writeBox("tkhd", aTkhdBw.getBytes());

        const aMdiaBw = new MP4BoxWriter();
        const aMdhdBw = new MP4BoxWriter();
        aMdhdBw.writeU8(0); aMdhdBw.write(new Uint8Array(3));
        aMdhdBw.writeU32(0); aMdhdBw.writeU32(0);
        aMdhdBw.writeU32(audioTimescale); aMdhdBw.writeU32(totalADur);
        aMdhdBw.writeU16(0x55c4); aMdhdBw.writeU16(0);
        aMdiaBw.writeBox("mdhd", aMdhdBw.getBytes());

        const aHdlrBw = new MP4BoxWriter();
        aHdlrBw.writeU8(0); aHdlrBw.write(new Uint8Array(3));
        aHdlrBw.writeU32(0);
        aHdlrBw.write(new Uint8Array([0x73, 0x6f, 0x75, 0x6e]));
        aHdlrBw.write(new Uint8Array(12));
        aHdlrBw.write(new Uint8Array([83, 111, 117, 110, 100, 72, 97, 110, 100, 108, 101, 114, 0]));
        aMdiaBw.writeBox("hdlr", aHdlrBw.getBytes());

        const aMinfBw = new MP4BoxWriter();
        const smhdBw = new MP4BoxWriter();
        smhdBw.writeU8(0); smhdBw.write(new Uint8Array(3));
        smhdBw.writeU16(0); smhdBw.writeU16(0);
        aMinfBw.writeBox("smhd", smhdBw.getBytes());
        aMinfBw.writeBox("dinf", dinfBw.getBytes());

        const aStblBw = new MP4BoxWriter();
        const aStsdBw = new MP4BoxWriter();
        aStsdBw.writeU8(0); aStsdBw.write(new Uint8Array(3));
        aStsdBw.writeU32(1); aStsdBw.write(aStsdEntry);
        aStblBw.writeBox("stsd", aStsdBw.getBytes());
        aStblBw.writeBox("stts", buildSttsBytes(aDurations));

        appendChunkBoxes(aStblBw, aChunkEntries, aSamples, mdatDataOffset);

        aMinfBw.writeBox("stbl", aStblBw.getBytes());
        aMdiaBw.writeBox("minf", aMinfBw.getBytes());
        aTrakBw.writeBox("mdia", aMdiaBw.getBytes());
        moovBw.writeBox("trak", aTrakBw.getBytes());
      }

      const fullMoov = new MP4BoxWriter();
      fullMoov.writeBox("moov", moovBw.getBytes());
      return fullMoov.getBytes();
    }

    const guessMoov = buildMoov(0);
    const moovLen = guessMoov.byteLength;
    const mdatHdrLen = 8;
    const mdatStart = ftypBytes.byteLength + moovLen;
    let mdatDataOffset = mdatStart + mdatHdrLen;

    let finalMoov = buildMoov(mdatDataOffset);
    if (finalMoov.byteLength !== moovLen) {
      mdatDataOffset += finalMoov.byteLength - moovLen;
      finalMoov = buildMoov(mdatDataOffset);
    }

    const finalFile = new Uint8Array(ftypBytes.byteLength + finalMoov.byteLength + mdatHdrLen + mdatPayloadLen);
    let cur = 0;
    finalFile.set(ftypBytes, cur); cur += ftypBytes.byteLength;
    finalFile.set(finalMoov, cur); cur += finalMoov.byteLength;

    const dvMdat = new DataView(finalFile.buffer, cur);
    dvMdat.setUint32(0, 8 + mdatPayloadLen, false);
    finalFile[cur + 4] = 0x6d; finalFile[cur + 5] = 0x64; finalFile[cur + 6] = 0x61; finalFile[cur + 7] = 0x74;
    cur += 8;

    for (const s of mdatSlices) {
      finalFile.set(s, cur);
      cur += s.byteLength;
    }

    return finalFile.buffer;
  }

  function patchMp4Duration(arrayBuffer, durationMs) {
    if (!arrayBuffer || arrayBuffer.byteLength < 16) return;
    const view = new DataView(arrayBuffer);
    const totalLen = arrayBuffer.byteLength;
    let offset = 0;
    const getBoxType = (off) =>
      String.fromCharCode(view.getUint8(off), view.getUint8(off + 1), view.getUint8(off + 2), view.getUint8(off + 3));

    while (offset + 8 <= totalLen) {
      const boxSize = view.getUint32(offset);
      if (boxSize < 8) break;
      if (getBoxType(offset + 4) === "moov") {
        let cur = offset + 8;
        const end = Math.min(offset + boxSize, totalLen);
        while (cur + 8 <= end) {
          const sz = view.getUint32(cur);
          if (sz < 8) break;
          if (getBoxType(cur + 4) === "mvhd" && cur + 36 <= totalLen && view.getUint8(cur + 8) === 0) {
            const timescale = view.getUint32(cur + 20) || 1000;
            view.setUint32(cur + 24, Math.round((durationMs / 1000) * timescale));
          }
          cur += sz;
        }
        break;
      }
      offset += boxSize;
    }
  }

  const RES_SPECS = {
    "1080p": {
      mode: "1080p",
      label: "1080p",
      fullLabel: "1080p FHD",
      badge: "1080P",
      portraitTag: "9:16 Shorts",
      landscapeTag: "16:9 Landscape",
      pw: 1080,
      ph: 1920,
      lw: 1920,
      lh: 1080,
      videoBps: 12000000,
      minFrameMs: 0
    },
    "2k": {
      mode: "2k",
      label: "2K",
      fullLabel: "2K QHD 1440p",
      badge: "2K 1440P",
      portraitTag: "2K Shorts",
      landscapeTag: "2K 16:9 QHD",
      pw: 1440,
      ph: 2560,
      lw: 2560,
      lh: 1440,
      videoBps: 18000000,
      minFrameMs: 0
    },
    "4k": {
      mode: "4k",
      label: "4K",
      fullLabel: "4K UHD 2160p",
      badge: "4K 2160P",
      portraitTag: "4K Shorts",
      landscapeTag: "4K 16:9 UHD",
      pw: 2160,
      ph: 3840,
      lw: 3840,
      lh: 2160,
      videoBps: 20000000,
      minFrameMs: 32
    }
  };

  class StudioGameRecorder {
    constructor(options) {
      this.getGameCanvas = options.getGameCanvas;
      this.getAudio = options.getAudio;
      this.getRatio = options.getRatio;
      this.getLevelNum = options.getLevelNum;
      this.onResizeNeeded = options.onResizeNeeded;
      this.onToast = options.onToast;
      this.onRecordingComplete = options.onRecordingComplete;

      this.recording = false;
      this.stopping = false;
      this.stopFlushTimer = null;
      this.recorder = null;
      this.chunks = [];
      this.startTime = 0;
      this.timerInterval = null;
      this.autoStopTimer = null;
      this.lastBlob = null;
      this.lastUrl = null;
      this.recCv = null;
      this.recCtx = null;
      this.captureDirect = false;
      this.vTrack = null;
      this.useManualRequestFrame = false;
      this.minFrameMs = 0;
      this.lastCaptureMs = 0;
      this.resMode = "1080p";
      this.rw = 1080;
      this.rh = 1920;
      this.isMp4 = true;
    }

    getResSpec() {
      return RES_SPECS[this.resMode] || RES_SPECS["1080p"];
    }

    getTargetDimensions() {
      const spec = this.getResSpec();
      const ratio = this.getRatio ? this.getRatio() : "9:16";
      return ratio === "16:9"
        ? { w: spec.lw, h: spec.lh, ratio }
        : { w: spec.pw, h: spec.ph, ratio };
    }

    setResolution(mode) {
      this.resMode = RES_SPECS[mode] ? mode : "1080p";
      this._updateButtonIdleLabel();
      if (this.onResizeNeeded && !this.recording) {
        this.onResizeNeeded();
      }
    }

    _updateButtonIdleLabel() {
      const btn = document.getElementById("btn-record");
      if (!btn || this.recording) return;
      const lbl = btn.querySelector(".rec-label");
      if (lbl) lbl.textContent = `REC ${this.getResSpec().label.toUpperCase()}`;
    }

    init() {
      const recBtn = document.getElementById("btn-record");
      const resSel = document.getElementById("sel-rec-res");
      if (recBtn) recBtn.addEventListener("click", () => this.toggle());
      if (resSel) {
        this.resMode = RES_SPECS[resSel.value] ? resSel.value : "1080p";
        this._updateButtonIdleLabel();
        resSel.addEventListener("change", (e) => {
          this.setResolution(e.target.value);
        });
      }
    }

    toggle() {
      if (this.recording) {
        this.stop();
      } else {
        this.start();
      }
    }

    cancelAutoStop() {
      if (this.autoStopTimer) {
        clearTimeout(this.autoStopTimer);
        this.autoStopTimer = null;
      }
    }

    scheduleAutoStop(delayMs = 2500) {
      this.cancelAutoStop();
      if (!this.recording) return;
      this.autoStopTimer = setTimeout(() => {
        this.autoStopTimer = null;
        if (this.recording) {
          this.stop();
        }
      }, delayMs);
    }

    prepareCanvas() {
      if (!this.recCv) {
        this.recCv = document.createElement("canvas");
        this.recCv.style.position = "fixed";
        this.recCv.style.left = "0px";
        this.recCv.style.top = "0px";
        this.recCv.style.width = "2px";
        this.recCv.style.height = "2px";
        this.recCv.style.pointerEvents = "none";
        this.recCv.style.opacity = "0.01";
        this.recCv.style.zIndex = "-100";
        document.body.appendChild(this.recCv);
      }
      const dims = this.getTargetDimensions();
      this.rw = this.recCv.width = dims.w;
      this.rh = this.recCv.height = dims.h;
      this.recCtx = this.recCv.getContext("2d");
      this.recCtx.imageSmoothingEnabled = true;
      this.recCtx.imageSmoothingQuality = "high";
    }

    renderFrame(force = false) {
      if (!this.recording) return;
      if (!force && this.minFrameMs > 0) {
        const now = performance.now();
        if (now - this.lastCaptureMs < this.minFrameMs) return;
        this.lastCaptureMs = now;
      }
      if (!this.captureDirect && this.recCtx) {
        const src = this.getGameCanvas ? this.getGameCanvas() : null;
        if (!src || !src.width || !src.height) return;
        this.recCtx.drawImage(src, 0, 0, this.rw, this.rh);
      }
      if (this.useManualRequestFrame && this.vTrack && this.vTrack.readyState === "live") {
        try { this.vTrack.requestFrame(); } catch (_) {}
      }
    }

    start() {
      if (this.recording) return;
      this.cancelAutoStop();
      clearTimeout(this.stopFlushTimer);
      this.stopFlushTimer = null;
      this.stopping = false;

      try {
        if (this.onResizeNeeded) this.onResizeNeeded();
        const spec = this.getResSpec();
        this.minFrameMs = spec.minFrameMs || 0;
        this.lastCaptureMs = 0;
        const dims = this.getTargetDimensions();
        this.rw = dims.w;
        this.rh = dims.h;

        const src = this.getGameCanvas ? this.getGameCanvas() : null;
        this.captureDirect = !!(src && src.width === this.rw && src.height === this.rh && typeof src.captureStream === "function");
        let captureSource = src;
        if (!this.captureDirect) {
          this.prepareCanvas();
          if (this.recCtx && src && src.width && src.height) {
            this.recCtx.drawImage(src, 0, 0, this.rw, this.rh);
          }
          captureSource = this.recCv;
        }

        let vStream = null;
        try {
          vStream = captureSource.captureStream(0);
        } catch (_) {
          vStream = captureSource.captureStream(60);
        }
        const vTrack = vStream.getVideoTracks()[0] || null;
        this.vTrack = vTrack;
        this.useManualRequestFrame = !!(vTrack && typeof vTrack.requestFrame === "function");
        if (!this.useManualRequestFrame) {
          vStream = captureSource.captureStream(60);
          this.vTrack = vStream.getVideoTracks()[0] || null;
        }
        let aTracks = [];
        try {
          const audio = this.getAudio ? this.getAudio() : null;
          if (audio) {
            const ac = audio.getAudioContext ? audio.getAudioContext() : null;
            if (ac && ac.state === "suspended") ac.resume().catch(() => {});
            const aStream = audio.getMediaStream ? audio.getMediaStream() : null;
            if (aStream) aTracks = aStream.getAudioTracks();
          }
        } catch (err) {
          console.warn("Audio capture setup warning:", err);
        }

        const candidates = spec.mode === "4k"
          ? [
              "video/mp4;codecs=avc1.640033,mp4a.40.2",
              "video/mp4;codecs=avc1,mp4a.40.2",
              "video/mp4",
              "video/webm;codecs=vp9,opus",
              "video/webm"
            ]
          : spec.mode === "2k"
            ? [
                "video/mp4;codecs=avc1.640033,mp4a.40.2",
                "video/mp4;codecs=avc1,mp4a.40.2",
                "video/mp4",
                "video/webm;codecs=vp9,opus",
                "video/webm"
              ]
            : [
                "video/mp4;codecs=avc1.640032,mp4a.40.2",
                "video/mp4;codecs=avc1.64002a,mp4a.40.2",
                "video/mp4;codecs=avc1,mp4a.40.2",
                "video/mp4",
                "video/webm;codecs=vp9,opus",
                "video/webm"
              ];

        const mime = candidates.find((m) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(m)) || "";
        this.isMp4 = !mime || mime.includes("mp4");

        const tracks = [...vStream.getVideoTracks()];
        if (aTracks.length > 0) tracks.push(...aTracks);
        const stream = new MediaStream(tracks);

        const opts = mime
          ? { mimeType: mime, videoBitsPerSecond: spec.videoBps, audioBitsPerSecond: 192000 }
          : { videoBitsPerSecond: spec.videoBps, audioBitsPerSecond: 192000 };

        const activeRecorder = new MediaRecorder(stream, opts);
        this.recorder = activeRecorder;
        this.isMp4 = (activeRecorder.mimeType || mime || "").includes("mp4");
        this.chunks = [];

        activeRecorder.ondataavailable = (e) => {
          if (this.recorder === activeRecorder && e.data && e.data.size > 0) {
            this.chunks.push(e.data);
          }
        };
        activeRecorder.onerror = (ev) => {
          console.warn("MediaRecorder error:", ev && ev.error ? ev.error.message : ev);
        };
        activeRecorder.onstop = () => {
          if (this.recorder === activeRecorder) {
            this.onStopComplete();
          }
        };

        activeRecorder.start(250);
        this.recording = true;
        this.startTime = Date.now();
        this.renderFrame();

        const btn = document.getElementById("btn-record");
        if (btn) {
          btn.classList.add("recording");
          const lbl = btn.querySelector(".rec-label");
          if (lbl) lbl.textContent = "STOP";
          const timer = document.getElementById("rec-timer");
          if (timer) {
            timer.hidden = false;
            timer.textContent = "00:00";
          }
        }

        clearInterval(this.timerInterval);
        this.timerInterval = setInterval(() => {
          const elapsed = Math.floor((Date.now() - this.startTime) / 1000);
          const m = String(Math.floor(elapsed / 60)).padStart(2, "0");
          const s = String(elapsed % 60).padStart(2, "0");
          const timer = document.getElementById("rec-timer");
          if (timer) timer.textContent = `${m}:${s}`;
        }, 1000);

        if (this.onToast) {
          this.onToast(`Recording Started (${spec.fullLabel} 60FPS)`);
        }
      } catch (err) {
        console.error("Recording start error:", err);
        if (this.onToast) this.onToast(`Recording error: ${err.message}`);
      }
    }

    stop(options = {}) {
      this.cancelAutoStop();
      clearTimeout(this.stopFlushTimer);
      this.stopFlushTimer = null;
      const rec = this.recorder;
      if (!this.recording || !rec) return;

      if (options.silent) {
        this.recording = false;
        this.stopping = false;
        clearInterval(this.timerInterval);
        rec.onstop = null;
        rec.ondataavailable = null;
        this.chunks = [];
        this.recorder = null;
        const btn = document.getElementById("btn-record");
        if (btn) {
          btn.classList.remove("recording");
          const timer = document.getElementById("rec-timer");
          if (timer) timer.hidden = true;
        }
        this._updateButtonIdleLabel();
        this.vTrack = null;
        this.useManualRequestFrame = false;
        if (rec.state !== "inactive") {
          try { rec.stop(); } catch (_) {}
        }
        return;
      }

      if (this.stopping) return;
      this.stopping = true;
      this.renderFrame(true);
      if (rec.state === "recording") {
        try { rec.requestData(); } catch (_) {}
      }

      // Give the encoder 160ms to flush the final video & audio fragment cleanly before rec.stop()
      this.stopFlushTimer = setTimeout(() => {
        this.stopFlushTimer = null;
        this.stopping = false;
        if (!this.recording || this.recorder !== rec) return;
        this.renderFrame(true);
        this.recording = false;
        clearInterval(this.timerInterval);

        const btn = document.getElementById("btn-record");
        if (btn) {
          btn.classList.remove("recording");
          const timer = document.getElementById("rec-timer");
          if (timer) timer.hidden = true;
        }
        this._updateButtonIdleLabel();
        this.vTrack = null;
        this.useManualRequestFrame = false;

        if (rec.state !== "inactive") {
          rec.stop();
        }
      }, 160);
    }

    async onStopComplete() {
      if (!this.chunks.length) return;

      const blobType = this.chunks[0]?.type || (this.isMp4 ? "video/mp4" : "video/webm");
      const rawBlob = new Blob(this.chunks, { type: blobType });

      if (this.isMp4) {
        try {
          const rawBuffer = await rawBlob.arrayBuffer();
          const progBuffer = remuxFMP4ToProgressive(rawBuffer, this.rw, this.rh);
          this.lastBlob = new Blob([progBuffer], { type: "video/mp4" });
        } catch (e) {
          console.warn("Progressive MP4 remux fallback:", e);
          try {
            const rawBuffer = await rawBlob.arrayBuffer();
            const elapsedMs = Math.max(1000, Date.now() - this.startTime);
            patchMp4Duration(rawBuffer, elapsedMs);
            this.lastBlob = new Blob([rawBuffer], { type: "video/mp4" });
          } catch (_) {
            this.lastBlob = rawBlob;
          }
        }
      } else {
        this.lastBlob = rawBlob;
      }

      if (this.lastUrl) URL.revokeObjectURL(this.lastUrl);
      this.lastUrl = URL.createObjectURL(this.lastBlob);

      const spec = this.getResSpec();
      const ratio = this.getRatio ? this.getRatio() : "9:16";
      const ext = this.isMp4 ? "mp4" : "webm";
      const fmtTag = this.isMp4 ? "MP4" : "WebM";
      const lvlNum = this.getLevelNum ? this.getLevelNum() : 2;

      const modal = document.getElementById("rec-modal");
      const video = document.getElementById("rec-video-preview");
      const videoBox = document.getElementById("rec-video-box");
      const dlBtn = document.getElementById("btn-rec-download");
      const specRes = document.getElementById("spec-res");
      const specFmt = document.getElementById("spec-fmt");
      const recBadge = document.getElementById("rec-badge");

      if (videoBox) {
        videoBox.classList.toggle("landscape", ratio === "16:9");
      }
      if (video) {
        video.src = this.lastUrl;
      }
      if (recBadge) {
        recBadge.textContent = `${spec.badge} 60FPS ${fmtTag} VIDEO READY`;
      }
      if (specRes) {
        specRes.textContent = `${this.rw} x ${this.rh} (${ratio === "9:16" ? spec.portraitTag : spec.landscapeTag})`;
      }
      if (specFmt) {
        specFmt.textContent = this.isMp4 ? "MP4 (H.264 / AAC)" : "WebM (VP9 / Opus)";
      }
      if (dlBtn) {
        dlBtn.href = this.lastUrl;
        dlBtn.download = `Fitness_Runner_Level_${lvlNum}_${this.rw}x${this.rh}_60fps.${ext}`;
        dlBtn.textContent = `Download ${spec.label} ${fmtTag} Video`;
      }
      if (modal) modal.hidden = false;
      if (this.onToast) this.onToast(`${spec.label} 60FPS ${fmtTag} Video Ready!`);
      if (this.onRecordingComplete) this.onRecordingComplete();
    }
  }

  global.StudioGameRecorder = StudioGameRecorder;
})(window);
