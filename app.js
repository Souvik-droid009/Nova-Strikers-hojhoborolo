import { FaceLandmarker, GestureRecognizer, FilesetResolver, DrawingUtils }
  from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14";

const video = document.getElementById("video");
const canvas = document.getElementById("canvas");
const info = document.getElementById("info");
const ctx = canvas.getContext("2d");
const drawing = new DrawingUtils(ctx);

// Your 5 memes, loaded once so they show instantly
const memeFiles = [
  "memes/meme1.jpg",
  "memes/meme2.jpg",
  "memes/meme3.jpg",
  "memes/meme4.jpg",
  "memes/meme5.jpg",
];
const memes = memeFiles.map((file) => {
  const img = new Image();
  img.src = file;
  return img;
});

// ---------- THE RULES: this is the part to play with ----------
// meme: 0 means the first meme, 1 the second, and so on
// s = face scores (0 to 1), g = hand gesture name
// distance between two points (0 = same spot, 1 = whole screen apart)
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// Order matters: the first rule that matches wins
const rules = [
  // Meme 1: hands raised up (knuckles above your forehead)
  { label: "Hands raised", meme: 0,
    test: (s, g, hands, face) => hands.some((h) => h[9].y < face[10].y) },

  // Meme 3: closed fist near the mouth
  { label: "Fist at mouth", meme: 2,
    test: (s, g, hands, face) => g === "Closed_Fist" && hands.some((h) => dist(h[9], face[13]) < 0.12) },

  // Meme 2: hand over the nose
  { label: "Hand on nose", meme: 1,
    test: (s, g, hands, face) => hands.some((h) => dist(h[9], face[1]) < 0.1) },

  // Meme 5: flat hand, fingers pointing sideways, palm down
  { label: "Palm down", meme: 4,
    test: (s, g, hands, face) => hands.some((h) =>
      Math.abs(h[12].x - h[0].x) > Math.abs(h[12].y - h[0].y) * 1.5 &&
      dist(h[12], h[0]) > dist(h[9], h[0]) * 1.5) },

  // Meme 4: open palm, fingers pointing up
  { label: "Palm up", meme: 3,
    test: (s, g, hands, face) => g === "Open_Palm" && hands.some((h) => h[12].y < h[0].y - 0.1) },
];
// --------------------------------------------------------------

let faceLandmarker;
let gestureRecognizer;

async function startCamera() {
  const stream = await navigator.mediaDevices.getUserMedia({ video: true });
  video.srcObject = stream;
}

async function setup() {
  const fileset = await FilesetResolver.forVisionTasks(
    "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm"
  );
  faceLandmarker = await FaceLandmarker.createFromOptions(fileset, {
    baseOptions: {
      modelAssetPath:
        "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task",
    },
    runningMode: "VIDEO",
    numFaces: 1,
    outputFaceBlendshapes: true,
  });
  gestureRecognizer = await GestureRecognizer.createFromOptions(fileset, {
    baseOptions: {
      modelAssetPath:
        "https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task",
    },
    runningMode: "VIDEO",
    numHands: 2,
  });
}

function loop() {
  if (video.readyState >= 2) {
    // Make the drawing layer the same size as the video
    if (canvas.width !== video.videoWidth) {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
    }
    const W = canvas.width;
    const H = canvas.height;
    const now = performance.now();

    const faceResult = faceLandmarker.detectForVideo(video, now);
    const handResult = gestureRecognizer.recognizeForVideo(video, now);

    ctx.clearRect(0, 0, W, H);

    // Draw scanning lines on hands
    for (const hand of handResult.landmarks) {
      drawing.drawConnectors(hand, GestureRecognizer.HAND_CONNECTIONS, { color: "#ffcc00", lineWidth: 3 });
    }

    // Which gesture is the first hand doing?
    let gesture = "None";
    if (handResult.gestures.length > 0) {
      gesture = handResult.gestures[0][0].categoryName;
    }

    if (faceResult.faceLandmarks.length > 0) {
      const face = faceResult.faceLandmarks[0];

      // Draw scanning lines on face
      drawing.drawConnectors(face, FaceLandmarker.FACE_LANDMARKS_TESSELATION, { color: "#00ffcc44", lineWidth: 1 });
      drawing.drawConnectors(face, FaceLandmarker.FACE_LANDMARKS_CONTOURS, { color: "#00ffcc", lineWidth: 2 });

      // Turn the expression scores into an easy list
      const scores = {};
      for (const item of faceResult.faceBlendshapes[0].categories) {
        scores[item.categoryName] = item.score;
      }

      // Show the live numbers so you can tune the rules
      info.textContent =
        "gesture:   " + gesture + "\n" +
        "jawOpen:   " + scores.jawOpen.toFixed(2) + "\n" +
        "smile:     " + ((scores.mouthSmileLeft + scores.mouthSmileRight) / 2).toFixed(2) + "\n" +
        "browsUp:   " + scores.browInnerUp.toFixed(2);

      // Does any rule match right now?
      const match = rules.find((rule) => rule.test(scores, gesture, handResult.landmarks, face));

      if (match) {
        const img = memes[match.meme];
        const faceWidth = Math.abs(face[454].x - face[234].x) * W;
        const w = faceWidth * 1.8;
        const h = w * (img.naturalHeight / img.naturalWidth);
        const cx = face[1].x * W;               // nose
        const cy = face[1].y * H - faceWidth * 0.1;

        // The canvas is mirrored, so flip back to keep the meme readable
        ctx.save();
        ctx.translate(cx, cy);
        ctx.scale(-1, 1);
        ctx.drawImage(img, -w / 2, -h / 2, w, h);
        ctx.restore();
      }
    } else {
      info.textContent = "gesture: " + gesture + "\n(no face found)";
    }
  }
  requestAnimationFrame(loop);
}

async function main() {
  await startCamera();
  await setup();
  loop();
}

main();