import sharp from "sharp";
export async function jpegWithGps(latitudeDegrees = 37) {
    const gpsEntries = 6;
    const gpsOffset = 26;
    const gpsIfdSize = 2 + gpsEntries * 12 + 4;
    const rationalsOffset = gpsOffset + gpsIfdSize;
    const tiff = Buffer.alloc(rationalsOffset + 7 * 8);
    tiff.write("II", 0);
    tiff.writeUInt16LE(42, 2);
    tiff.writeUInt32LE(8, 4);
    tiff.writeUInt16LE(1, 8);
    tiff.writeUInt16LE(0x8825, 10);
    tiff.writeUInt16LE(4, 12);
    tiff.writeUInt32LE(1, 14);
    tiff.writeUInt32LE(gpsOffset, 18);
    tiff.writeUInt32LE(0, 22);
    tiff.writeUInt16LE(gpsEntries, gpsOffset);
    const specs = [
        [0x0000, 1, 4, 0],
        [0x0001, 2, 2, 0],
        [0x0002, 5, 3, rationalsOffset],
        [0x0003, 2, 2, 0],
        [0x0004, 5, 3, rationalsOffset + 24],
        [0x001f, 5, 1, rationalsOffset + 48],
    ];
    specs.forEach(([tag, type, count, value], index) => {
        const position = gpsOffset + 2 + index * 12;
        tiff.writeUInt16LE(tag, position);
        tiff.writeUInt16LE(type, position + 2);
        tiff.writeUInt32LE(count, position + 4);
        if (tag === 0)
            tiff.set([2, 3, 0, 0], position + 8);
        else if (type === 2)
            tiff.write(tag === 1 ? "N\0" : "W\0", position + 8, "ascii");
        else
            tiff.writeUInt32LE(value, position + 8);
    });
    [
        [rationalsOffset, latitudeDegrees, 1],
        [rationalsOffset + 8, 46, 1],
        [rationalsOffset + 16, 3000, 100],
        [rationalsOffset + 24, 122, 1],
        [rationalsOffset + 32, 25, 1],
        [rationalsOffset + 40, 9000, 100],
        [rationalsOffset + 48, 5, 1],
    ].forEach(([offset, numerator, denominator]) => {
        tiff.writeUInt32LE(numerator, offset);
        tiff.writeUInt32LE(denominator, offset + 4);
    });
    const exif = Buffer.concat([Buffer.from("Exif\0\0"), tiff]);
    const app1Length = exif.length + 2;
    const app1 = Buffer.concat([
        Buffer.from([0xff, 0xe1, app1Length >> 8, app1Length & 0xff]),
        exif,
    ]);
    const encoded = await sharp({
        create: {
            width: 1,
            height: 1,
            channels: 3,
            background: { r: 0, g: 0, b: 0 },
        },
    })
        .jpeg()
        .toBuffer();
    return Buffer.concat([encoded.subarray(0, 2), app1, encoded.subarray(2)]);
}
export const validPng = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADUlEQVQImWNgYGBgAAAABQABh6FO1AAAAABJRU5ErkJggg==", "base64");
