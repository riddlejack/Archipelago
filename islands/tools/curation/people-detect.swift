// people-detect.swift: who might be in each photograph, by Apple's Vision framework on this Mac (no network).
// A helper for tools/curation/people-suggest.py, which turns its counts into suggested people marks for Jack to
// confirm on the curation page. It never writes a mark.
//
//   swift tools/curation/people-detect.swift <image>...   ->  one JSON line per image:
//   {"path": ..., "w": px, "h": px, "humans": [[x, y, w, h, confidence], ...], "faces": [...], "tiled": [...]}
// (tiled: people and faces found in a 3 x 3 grid of half-size tiles, for small figures far off).
// Boxes are fractions of the image (Vision's normalized coordinates, origin bottom left).
import Foundation
import ImageIO
import Vision

func boxes(_ obs: [VNDetectedObjectObservation]?) -> [[Double]] {
    (obs ?? []).map { o in
        let b = o.boundingBox
        return [b.origin.x, b.origin.y, b.width, b.height, Double(o.confidence)].map { ($0 * 1000).rounded() / 1000 }
    }
}

for path in CommandLine.arguments.dropFirst() {
    var out: [String: Any] = ["path": path]
    guard let src = CGImageSourceCreateWithURL(URL(fileURLWithPath: path) as CFURL, nil),
          let img = CGImageSourceCreateImageAtIndex(src, 0, nil) else {
        out["error"] = "unreadable"
        print(String(data: try! JSONSerialization.data(withJSONObject: out), encoding: .utf8)!)
        continue
    }
    out["w"] = img.width
    out["h"] = img.height
    let humans = VNDetectHumanRectanglesRequest()
    humans.upperBodyOnly = false
    let faces = VNDetectFaceRectanglesRequest()
    do {
        try VNImageRequestHandler(cgImage: img, options: [:]).perform([humans, faces])
        out["humans"] = boxes(humans.results)
        out["faces"] = boxes(faces.results)
        // Small figures far off are missed at the whole frame (Vision scales it down), so the frame is looked at
        // again in a 3 x 3 grid of overlapping tiles; tile boxes are mapped back to the whole frame.
        var tiled: [[Double]] = []
        let W = Double(img.width), H = Double(img.height), tw = W / 2, th = H / 2
        for i in 0..<3 { for j in 0..<3 {
            let x0 = Double(i) * tw / 2, y0 = Double(j) * th / 2
            guard let tile = img.cropping(to: CGRect(x: x0, y: y0, width: tw, height: th)) else { continue }
            let h = VNDetectHumanRectanglesRequest(); h.upperBodyOnly = false
            let f = VNDetectFaceRectanglesRequest()
            try VNImageRequestHandler(cgImage: tile, options: [:]).perform([h, f])
            for b in boxes(h.results) + boxes(f.results) {
                // tile box (origin bottom left of the tile) to the frame's (origin bottom left); the crop's y is from the top
                let fx = (x0 + b[0] * tw) / W, fy = (H - y0 - th + b[1] * th) / H
                tiled.append([fx, fy, b[2] * tw / W, b[3] * th / H, b[4]].map { ($0 * 1000).rounded() / 1000 })
            }
        } }
        out["tiled"] = tiled
    } catch {
        out["error"] = "\(error)"
    }
    print(String(data: try! JSONSerialization.data(withJSONObject: out), encoding: .utf8)!)
}
