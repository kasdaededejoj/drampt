# Plan: sets, a camera, and video from the 3D studio

Status: **built** as **0.9.0**: the owner moved it ahead ("then execute"), so the Lite interface and tablet/phone become 1.0. Decisions taken with the recommendations: ◆1 now; ◆2 drampt's own MP4 writer (`mp4.js`); ◆3 Send saves videos (`.mp4` or `.webm`, signature checked, 60 MB at most); ◆4 no watermark. Test: `tools/e2e/sets-camera.js` (31 checks).

Where the build differs from this plan:
- **Walk mode** is drampt's own short code (pointer lock where the browser allows it, else drag to look), not the `PointerLockControls` add-on, which isn't vendored.
- **The light sweep** uses a directional light passing across the piece, with the set's lights dimmed to 30 %. **The reveal** fades the background and fog with the exposure, so it works on light sets as well.
- **Turntable** turns the piece (every shown object, a folder as one) while the camera stays still, as on a real product turntable. Circling the camera through a cove or gallery would pass through its walls. The camera-circling move is kept as **Orbit**, for the Void set or none.
- **Framing** for ready-made moves fits the piece's height to the frame's height and its width to the frame's width, so tall, thin pieces fill a 9:16 frame.
- **Exporting the set** with GLB or OBJ (a toggle) isn't built: sets never export.
- **Send** for a video is in the Video panel (and the timelapse panel), not the top bar.
- **The timelapse** also offers the sheet's own shape, and brush strokes grow along their spines (0.8.0's core points); a mirrored pair draws together.
- **Shadows**: every light got a small normal offset, and the runway a soft front light, so curved bodies don't band.
- **Background blur** is three's BokehPass: it softens with distance from the focus plane, and suits a close subject with space behind it. Written to be executed by a Claude session on branch `claude/determined-planck-u94w9l`, from this file and the code alone. Read `CLAUDE.md` first: screenshots of every changed screen, validate and test before each commit, vendor everything, keep the server small.

## The owner's ask

"Can I put myself inside a simulated 3D environment?" then "How do I make it into a video, for marketing?" then "So a simulated environment with a camera is needed."

Today the 3D studio has a grey floor, lighting presets, and an orbit view. The only ways to get a video out are to screen-record it, record a phone in AR, or take the model to Blender. This plan adds:
1. **Sets:** places to stage the work.
2. **A camera:** a real object in the scene, aimed and moved like one on a shoot.
3. **Talent:** you, or a model, standing on the set.
4. **Record:** a smooth MP4 in the shape each platform wants.
5. **Sketch timelapse:** the 2D sheet replays itself being drawn, as a video.

What it is and isn't, said once and in the README: real-time 3D, so a clean, well-lit product render (shadows, reflections, background blur, fog), not a film-quality render. For hero campaign footage, finish in Blender (drampt's GLB opens there).

## Part 1: sets

A **Set** menu in the 3D options bar (and in the Lite interface's ⋯), with these sets:

| Set | Built from | Good for |
| --- | --- | --- |
| **Studio cove** | A seamless backdrop: the floor curves up into the back wall (a plane bent along a quarter circle, radius 120 cm) | Clean product shots, lookbooks |
| **Runway** | A long floor (12 m), a row of overhead spots, dark side walls fading to black | Walk-through and push-in shots |
| **Concrete** | A floor and two walls with a procedural concrete texture (canvas noise plus a few drawn seams), cool light from one side | Streetwear mood |
| **White cube** | A gallery room with skirting and a ceiling light grid | Pieces shown like objects of art |
| **Void** | No walls, a black floor that reflects a little, low fog, a single rim light | Teasers: shapes coming out of the dark |
| **None** | Today's floor and grid | Working |

- **Each set has a few dials** in Properties (nothing selected, Scene): colour (cove, cube, void), fog amount, floor shine (none to mirror-like) and light mood (soft, hard, dusk). They're stored in the scene `settings`, so undo and autosave cover them.
- **Everything is built in drampt** from geometry and canvas textures. Nothing is downloaded at run time, and no outside scene files are needed.
- **Reflections come from the set itself:** render the set into an environment map with `PMREMGenerator.fromScene` once when the set or its dials change, so metal (the relief finishes) reflects the room it stands in.
- **Floor shine** uses the real-time reflection in three's `Reflector` add-on (vendored from the same three 0.186.1 package). With floor shine off, there's no reflection cost.
- **Lights:** each set brings its own lights. The existing lighting presets still apply on top (Studio, Sun, Runway, Flat), and your own lights stay yours.
- **The set isn't an object:** it isn't selectable, can't be moved by accident, and isn't exported in GLB or OBJ (a toggle in the Export menu can include it).

## Part 2: the camera

- **＋ Add → Camera** puts a camera object in the scene, shown as a small camera shape with its view cone. It appears in the Outliner and moves and turns with the usual tools. A scene can have several cameras.
- **Properties for the selected camera:**
  - **Lens:** 24, 35, 50, 85 or 135 mm (field of view from a full-frame sensor)
  - **Frame:** 9:16 (Reels, TikTok, Stories), 4:5 (Instagram feed), 1:1, 16:9
  - **Background blur:** on or off, with a focus point and the amount (f/1.4 to f/16). It uses the vendored `BokehPass` post-process (with `EffectComposer`, `RenderPass` and `OutputPass`).
- **Look through:** **Look through camera** (or `0` on the number row, as in Blender) shows exactly what the camera sees. The frame's shape is outlined, and outside it is dimmed. While you're looking through it, orbiting moves the camera itself, which is how you compose.
- **Shots:** a **Shots** strip appears along the bottom while a camera is selected.
  - **＋ Shot** stores where the camera is, where it looks, its lens and the focus point
  - the camera glides between shots in order (positions on a smooth curve, eased in and out)
  - each shot has a hold time and a travel time; drag to reorder; click one to jump the camera there
  - the strip shows the total length, and **▶ Preview** plays it in the viewport
- **Ready-made moves** (the **Move ▾** menu fills in the shots for the selected object or folder, which you can then edit):

| Move | What it does |
| --- | --- |
| **Turntable** | One full circle around the piece at eye level, evenly paced |
| **Push-in** | From a wide shot to a close-up on a detail (the point you click) |
| **Crane up** | From floor level, rising to look down on the piece |
| **Walk past** | Moves sideways past the piece, as if walking by it on the runway |
| **Light sweep** | The camera stays still while a light passes across the piece, for relief and metal |
| **Reveal** | In the Void set, a light fades up from black onto the piece |

- **Walk mode:** **Walk** in the 3D tools, or `` ` ``. W/A/S/D moves you, the mouse looks around, Shift walks faster, and you stand at eye height (165 cm, adjustable). Use it to scout an angle from where a person would stand, then **＋ Shot** keeps it. Esc leaves walk mode. It uses the pointer-lock browser feature; on the test page, if pointer lock isn't allowed, looking around uses right-drag instead.

## Part 3: talent (you, or a model, on the set)

- **A scan of yourself:** works today through **Import** (Polycam or Scaniverse export a GLB or OBJ), at real scale in cm. This plan adds **Place on set**, which stands the scan on the floor at the set's centre and facing the camera.
- **A model from your measurements:** **＋ Add → Model** builds a full-body mannequin the way the dress form is built:
  - lathed and lofted sections for the torso, arms and legs, in a relaxed A-pose
  - set by height, bust, waist, hip, inseam, shoulder width and arm length
  - finishes as for any object: matte white, skin-neutral, black
- **Limits:**
  - neither moves (no walking or posing animation)
  - garments don't drape onto them; drampt has no cloth simulation
  - for draping, export to CLO3D or Marvelous Designer

## Part 4: record a video

**Export ▾ → Video…** opens a small panel:
- **Camera:** which camera, and its shots (or a ready-made move, chosen here)
- **Size:** 1080 × 1920 (9:16), 1080 × 1350 (4:5), 1080 × 1080, or 1920 × 1080, from the camera's frame; and a half-size draft for quick tests
- **Frames per second:** 30 (or 60)
- **Length:** from the shots (or 4–30 s for a ready-made move)
- **Loop:** ends where it starts, for seamless loops
- **Record** shows progress (frame 120 of 300) and can be cancelled

**How it's made: frame by frame, not filmed live.**
- For each frame, drampt sets the camera and lights to that moment and renders at the output size into an off-screen target.
- It hands the picture to the browser's video encoder (WebCodecs `VideoEncoder`, H.264).
- Every frame is complete, so the video is smooth on any computer, however slow its live view.
- The encoded frames are put into an MP4 file ◆2. A poster PNG (the first frame) is saved beside it.

If the browser has no WebCodecs H.264 encoder, it falls back to MediaRecorder: a live recording of the view as WebM, said plainly, with a note that it may stutter on a slow machine.

**Send** in 3D, while the Video panel is open, saves the MP4 and the poster into `drampt-sketches/` and posts both lines to the conversation ◆3.

## Part 5: sketch timelapse (2D)

**Export ▾ → Timelapse video…** replays the sheet being drawn, in 2D:
- **Order:** strokes appear in the order they were drawn: layer by layer, bottom to top, and within a layer in the order the strokes were added.
- **Brush strokes draw themselves:** each stroke is rebuilt from a growing part of its spine (from 0.8.0's core points), so it looks drawn, not faded in. Pen paths draw along their length. Pasted pictures fade in.
- **Settings:** the same sizes and frame rates as the 3D video. The length is set by **Speed** (strokes per second, or a fixed total of 6–30 s), with an end **Hold** on the finished sheet.
- **The area** is the scope if there is one, else the sheet or the drawing.

## Decisions for the owner ◆

1. **◆ Order.** 1.0 after the Lite interface and tablet/phone (recommended: Lite is the base its Shots strip and Video panel sit on), or now, before them.
2. **◆ Writing the MP4.**
   - **(a) recommended:** a small MP4 writer of drampt's own (about 250 lines, like `pdf.js`), with no new library.
   - **(b)** vendor the `mp4-muxer` library (MIT).
   - Either way the browser does the encoding.
3. **◆ Videos into the project.** Allowing Send to save `.mp4` means the server accepts one more file type: about 10 lines, a 150 MB limit, and a check that the file is a real MP4 (it starts with an `ftyp` box), the same way it checks `.glb`. Recommended. Without it, videos only download through Export.
4. **◆ A watermark.** None (recommended), or a small "drampt" mark in a corner, off by default.

## Libraries to add (vendored, pinned, licences in `vendor/LICENSES.txt`)

From the same three.js 0.186.1 package (MIT), added to the server's file list:
- `addons/objects/Reflector.js`
- `addons/postprocessing/EffectComposer.js`, `RenderPass.js`, `ShaderPass.js`, `BokehPass.js`, `OutputPass.js`, `Pass.js`, `MaskPass.js`
- `addons/shaders/BokehShader.js`, `CopyShader.js`, `OutputShader.js`
- `addons/controls/PointerLockControls.js`

Nothing else, unless the owner picks (b) in ◆2.

## Build order

1. Sets (no camera yet; the orbit view shows them).
2. Camera object, Look through, the frame overlay, lens and background blur.
3. Shots strip, ready-made moves and Preview.
4. Record: frame-by-frame rendering, the MP4 writer, the poster, Export and Send (server change if ◆3).
5. Walk mode.
6. Talent: Place on set, and the measured model.
7. Sketch timelapse.

## Tests (`tools/e2e/sets-camera.js`, `tools/e2e/timelapse.js`)

- **Sets:** each set builds, shows in a screenshot, and survives undo and a reload; set dials change the scene; the set isn't in GLB unless asked.
- **Camera:** Add → Camera appears in the Outliner; Look through shows the frame in the chosen shape; lens changes the field of view; blur on and off.
- **Shots:** two shots and Preview: the camera passes through both at the right times (positions checked at 0, ½ and 1).
- **Ready-made moves:** a turntable ends where it starts; a push-in ends closer.
- **Walk mode:** W moves the camera forward at eye height; Esc leaves.
- **Record:** a 2-second, 270 × 480 draft.
  - the file starts with `ftyp` and holds `moov`
  - its sample count is 60 at 30 fps; its duration is 2 s
  - it decodes in the browser (a `<video>` element loads it and reports its length)
  - the poster PNG matches the first frame
  - the WebM fallback runs when WebCodecs is hidden
- **Send (if ◆3):** the server saves `.mp4` and refuses a file that isn't one.
- **Timelapse:** a sheet with three strokes gives a video whose middle frame shows some, but not all, of them.
- **All earlier tests still pass.**

## Screenshots for the owner

- each set with the sheath (relief, oxidised silver) on it
- Look through camera in 9:16 with the frame and the Shots strip
- background blur on a close-up
- walk mode at eye level on the runway
- the Video panel mid-recording
- a still from a finished turntable, and from the timelapse

The finished MP4s are sent too.

## Out of scope (say so if asked)

- Cloth simulation and draping; animated people or walk cycles.
- Sound or music (add it in a video editor or the platform's own app).
- Film-quality rendering (path tracing); editing several clips together.
- Live streaming.
- Recording on a phone or tablet: the Video panel works in the plugin and the test page on a computer. On a phone, it shows the AR route (USDZ plus the phone's screen recorder) instead.
