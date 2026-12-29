# Ridge Rally

Race three gravel circuits through the Slimeworld valley. Take on three rivals, chase your own ghost or win the Ridge Cup.

**[Play Ridge Rally in your browser](https://rupertgermann.github.io/ridge-rally/)** · [Play offline](#play-offline) · [Controls](#controls) · [Build](#build-and-test)

[![Ridge Rally’s orange number 27 kicks up dust on a forest road](public/social.jpg)](https://rupertgermann.github.io/ridge-rally/)

[Watch the 35-second gameplay capture](preview/ridge-rally.mp4) or [see the first jump at Sunsteppe](preview/ridge-rally.jpg). An AI driver took the wheel for the recording. The shots use the game’s driving and replay cameras, with the jump shown at half speed.

## Play offline

Open [dist/rally.html](dist/rally.html) on GitHub and click **Download raw file**. Open the saved file in a browser with hardware-accelerated WebGL 2. It includes the game, its Slime modules and its audio.

## First lap

Press **Enter** to race. On Lake Run, hold **W** through the start lights and the first left. When the left arrow marked **5** counts down to **10 m**, hold **A**. Release **A** as the road straightens. The next call is a fast right.

A **left one** is tight. A **left six** is fast. Brake before tighter bends and ease back onto the throttle as you unwind the steering. On a hairpin, a short tap of **Space** lets the rear rotate. Release it and countersteer to catch the slide.

You can press **D** before releasing **A** when you need to change direction quickly. The most recent steering key takes priority. Hold **W** and tap **S** to brake, then release **S** to get back on the power. In fast turns, holding the steering near full lock gives the tyres more lateral grip and eases off the power. The effect fades on grass and when you pull the handbrake.

Press **L** to learn a course. Mint arrows trace the worn line. Amber means ease off. Red means brake. The suggested speed accounts for the next bend, the slope and the available grip. Hill hold keeps a stopped car from rolling away with the pedals released.

## Events

| Event | Format |
| --- | --- |
| Race | Three laps against three rivals. Pick Rookie, Club or Pro with the left and right arrows. |
| Time Trial | One timed lap against your best run. The ghost and time gap appear on your next attempt. |
| Ridge Cup | Three two-lap races. You start on the selected stage in the selected weather. Each finish sets the grid for the next stage. |

Lake Run follows the lakeshore for 836 metres. Frostpine climbs into the snow and descends through a forest over 856 metres. Sunsteppe is a 546-metre sprint with two jumps. Line up straight before the crest, then brake for the bend when the tyres touch down.

Cup places earn **10, 6, 4 and 2 points**. A non-finish earns zero. Wins break a tie, followed by the lowest combined time. While the finish screen holds your car at the line, the simulation lets the remaining drivers complete their races. They have two minutes of simulated time to finish.

Time Trial keeps a separate record for wet and dry gravel on each circuit. Sunrise, sunset and night share dry conditions. Preferences and best runs use the browser's local storage when available. The Cup and instant replay last for the current session.

## Controls

| Key | Action |
| --- | --- |
| Enter, T, G | Select the highlighted event, start Time Trial, start Ridge Cup |
| B, F | Cycle stages and weather in the main menu |
| W, A, S, D or arrows | Accelerate, steer and brake. Hold the brake at a stop to reverse. |
| Space | Handbrake |
| C, hold V | Cycle chase, far chase, bonnet and cockpit. Hold V to look back. |
| J, Z, X | Toggle the automatic or sequential six-speed gearbox. Z shifts down and X shifts up. |
| R | Recover at the last safe position with a two-second hold. When paused, restart the race. |
| Esc or P | Pause or resume |
| N, M | Toggle co-driver calls or all sound |
| L | Toggle the racing line and braking hints |
| H, Q | Hide driving instruments or change graphics quality |
| E | Watch the replay from pause or results once five seconds have elapsed |

On a standard gamepad, steer with the left stick and use the triggers for throttle and brake. The bottom face button operates the handbrake, the right button looks back, the left recovers and the top changes camera. The shoulder buttons shift in manual mode. Start pauses the race. Supported controllers give short pulses on landings, impacts, shifts and slides. Touch controls use the automatic gearbox.

## Replays and photos

The replay keeps the most recent five minutes. Press **Space** to play or pause, **← / →** to seek five seconds, **↑ / ↓** to change speed and **C** to cycle cameras. You can also drag the timeline. **Esc** returns to the exact paused race or result.

Press **T** or click **Data** to see throttle, brakes, steering angle and engine speed. On taller screens the panel also shows each wheel's travel in millimetres. Positive numbers mean compression. Step through a jump to see the suspension extend in the air and compress on landing.

| [Sunsteppe at 3.533 s](preview/rally-flight.jpg) | [Sunsteppe at 3.980 s](preview/rally-landing.jpg) |
| --- | --- |
| ![Airborne at 83 km/h with all four wheels at full extension](preview/rally-flight.jpg) | ![Back on the gravel with 27 to 38 mm of compression](preview/rally-landing.jpg) |
| All four wheels extend 95 mm. | The front right compresses 38 mm as the car lands. |

Drag the scene to orbit the car, or press **O**. Scroll or press **+ / −** to zoom. Use **comma** and **period** to step back or forward by 1/30 second. **H** hides the controls. Press **F** or click **Save JPG** to pause and download the shot without the interface. Select high graphics quality with **Q** before taking a photo for the sharpest image.

## How it works

The Slime client exports the original valley's height field and trees. Each stage grades that terrain along a curved, banked road and clears vegetation in its path. Slimeworld's WebGL renderer draws the terrain, weather, water, shadows and final image. The vehicles, course furniture, road and particles join those passes in [world.mjs](rally/world.mjs).

[physics.mjs](rally/physics.mjs) advances in fixed 1/120-second steps. Two axle forces share available grip between braking, driving and cornering. The model includes longitudinal load transfer, steering response, stability assistance, surface resistance and reduced wet grip. Four terrain samples control body height, pitch, roll and individual wheel travel. Airborne cars retain momentum and fall under gravity until contact returns. Opponents use the same car physics and collision rules.

The handling is tuned for keyboard and controller play. It uses a simplified tyre and suspension model. There is no structural damage or tyre wear. Headlight shadows on the road approximate the other cars' footprints. Trackside objects do not cast headlight shadows.

Engine, transmission, gravel, rain, collision and thunder sounds are synthesized with Web Audio. The thirteen spoken pace notes were generated with Sound, edited and embedded locally. The game has no music or network dependency.

## Build and test

From the repository root, use a recent Node.js release and npm.

```sh
npm ci
npm test
npm run build
```

The build bundles the game in [rally/](rally/), the WebGL renderer in [web/device.mjs](web/device.mjs) and the precompiled WebAssembly and shaders in [engine/compiled/](engine/compiled/) into `dist/rally.html`. This works without a separate Slimeworld checkout or a Slime compiler.

After changing the Slime sources, install [Slime 0.0.8](https://github.com/robzilla1738/slime), Clang and wasm-ld. Put these tools on your PATH or set `SLIME` to the absolute path of the Slime compiler. Then rebuild the engine and game together.

```sh
npm run build:engine
```

## Publishing

Enable the [pre-push hook](.githooks/pre-push) once per clone.

```sh
git config --local core.hooksPath .githooks
```

Run `npm run build` and commit `dist/rally.html` with your game changes. Before a push, the hook tests and rebuilds the outgoing commit in a temporary directory. It stops the push if the committed HTML is missing or differs from the local build.

Every push to `main` triggers the [Pages workflow](.github/workflows/pages.yml). GitHub publishes only `dist/rally.html` as `index.html` and `public/social.jpg` as `social.jpg` from that commit. All game compilation happens locally.

## Engine credits

Ridge Rally builds on Robert Courson’s [Slimeworld at 4fca34e](https://github.com/robzilla1738/slimeworld/tree/4fca34edc5920e4aef8d57e2b4e4892adb97d514). The [engine sources](engine/), shader packaging code and WebGL renderer come from that project. The rally changes expose the terrain and trees, grade the circuits, integrate the driving cameras and draw cars and road geometry in the scene and shadow passes.
