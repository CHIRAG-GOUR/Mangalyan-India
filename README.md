# Celestial Launch

Before implementing the full application, create the first cinematic vertical slice: one highly detailed rocket on a launch pad inside a professional aerospace facility at night. I want to see the maximum graphical quality you can achieve in the browser. Spend your effort on the rocket geometry, materials, PBR, lighting, launch tower, atmosphere, Earth/sky, engine exhaust, smoke, steam, camera, audio architecture and mission-control overlay. Do not build placeholder dashboards or unrelated pages yet. Run it and inspect the actual browser result. Iterate until the scene looks premium.

# 🚨 MAXIMUM GRAPHICS + SPACE EXPERIENCE DIRECTIVE

THIS IS A HIGH-END 3D SPACE/AEROSPACE SIMULATION.

I WANT THE BEST VISUAL AND TECHNICAL OUTCOME YOU ARE CAPABLE OF PRODUCING.

Use the highest-quality coding/reasoning model, maximum available generation capability, and the most capable implementation approach available in the current Lovable environment.

DO NOT optimize for "simple", "quick", "minimal", or "easy".

Optimize for:

MAXIMUM VISUAL QUALITY

MAXIMUM 3D DETAIL

MAXIMUM IMMERSION

MAXIMUM REALISM

MAXIMUM TECHNICAL QUALITY

MAXIMUM PERFORMANCE WITHIN REASONABLE BROWSER LIMITS

The result should look like a premium professional aerospace/space simulation.

---

# SPACE-FIRST VISUAL IDENTITY

Every part of the application must feel like it belongs to the same advanced aerospace universe.

This includes:

- 3D environments

- rocket

- launch facility

- mission control

- laboratories

- launch pad

- telemetry

- UI

- lighting

- sounds

- animations

- planets

- atmosphere

- spacecraft

- loading screen

- transitions

Do NOT create a generic dark dashboard and place a rocket inside it.

The entire experience must be SPACE THEMED.

---

# TARGET VISUAL QUALITY

Aim for the highest-quality real-time browser graphics achievable using:

React Three Fiber

Three.js

WebGL

WebGPU where supported

custom GLSL shaders

GPU particles

PBR materials

HDR lighting

post-processing

procedural environments

optimized high-resolution textures

advanced lighting

atmospheric effects

Think:

PROFESSIONAL AEROSPACE VISUALIZATION

+

SCI-FI MISSION CONTROL

+

REALISTIC SPACE ENVIRONMENT

+

CINEMATIC LAUNCH

+

ENGINEERING DIGITAL TWIN

NOT:

cartoon

children's game

basic Three.js demo

generic SaaS dashboard

flat web application

---

# CINEMATIC SPACE ATMOSPHERE

The application should feel like the user has entered an actual aerospace mission facility.

Use:

deep-space blacks

dark graphite

steel

titanium

matte white spacecraft surfaces

subtle cyan instrumentation

amber warning indicators

green GO indicators

red emergency indicators

cool industrial lighting

warm engine lighting

blue atmospheric lighting

Use color carefully.

Do NOT make everything neon.

Do NOT use excessive glowing outlines.

Do NOT make it look like a cyberpunk game.

The aesthetic should be:

REALISTIC + FUTURISTIC + PROFESSIONAL.

---

# SPACE ENVIRONMENT

Build a beautiful, realistic space environment.

Include:

realistic star field

subtle nebula/background variation

Earth

Moon

Mars

Sun

planetary atmospheres

orbital paths

spacecraft

debris where appropriate

The stars should NOT look like random white dots on a black background.

Use depth and subtle variation.

---

# EARTH

Make Earth one of the visual hero elements.

Use:

high-quality procedural textures where possible

cloud layers

atmospheric scattering

ocean reflections

land

night-side lighting

city-light approximation

terminator

sun illumination

thin atmospheric limb

The Earth should look beautiful from orbit.

When the rocket leaves the atmosphere, transition from:

BLUE SKY

to

HIGH ATMOSPHERE

to

BLACK SPACE

with realistic atmospheric behavior.

---

# ATMOSPHERE

Implement an atmospheric scattering effect.

The horizon should gradually change from:

blue

to pale blue

to dark blue

to black

depending on altitude and camera position.

Use shaders rather than a simple blue fog.

---

# SUN

The Sun should act as an actual light source in the space environment.

Use:

directional sunlight

strong directional shadows

spacecraft highlights

planetary illumination

night-side transition

Do not represent the Sun simply as a flat glowing sphere.

---

# LAUNCH FACILITY — HIGH DETAIL

The launch facility should feel enormous.

Use realistic industrial scale.

Include:

massive launch tower

service arms

umbilicals

pipes

cables

structural steel

maintenance platforms

elevators

lights

warning systems

ground vehicles

fuel systems

water deluge

flame trench

exhaust infrastructure

security systems

weather instruments

Add believable small details.

The environment should still look impressive when the camera is close to the rocket.

---

# ROCKET — HERO ASSET

The rocket is the primary visual object.

Spend significant effort on it.

It must have:

realistic proportions

detailed geometry

PBR materials

panel seams

structural joints

pipes

valves

cables

thermal protection

engine hardware

fasteners

warning markings

serial markings

subtle wear

different material roughness

Use high-quality geometry.

Do NOT create a simple cylinder with fins.

Do NOT use a primitive-looking placeholder as the final rocket.

---

# ENGINE SECTION

The engine section should be extremely detailed.

Include:

multiple engines

turbomachinery

pipes

fuel lines

gimbal mechanisms

thrust structure

thermal shielding

engine bells

mounting structures

The engine section should look impressive during:

inspection

assembly

engine test

launch

---

# ENGINE EXHAUST

The launch exhaust should be one of the best visual effects in the entire application.

Use:

GPU particles

procedural noise

animated shaders

emissive materials

plume expansion

smoke

steam

heat distortion

light interaction

At sea level, exhaust should appear dense and constrained.

As altitude increases, plume behavior should change.

---

# LAUNCH LIGHTING

During ignition:

the rocket engine should illuminate:

launch pad

tower

ground

smoke

steam

nearby structures

The environment should visibly react to the engine.

Do not simply display a bright orange particle effect.

Make the light interaction part of the launch experience.

---

# SMOKE + STEAM

Create high-quality smoke and steam.

Smoke should:

expand

rise

move with wind

react to rocket thrust

remain after liftoff

gradually dissipate

Steam from the water deluge should:

spread around the engine

catch the engine light

rise vertically

mix with smoke

---

# WATER DELUGE

The launch pad should have a sophisticated water suppression system.

At ignition:

water activates.

Then:

steam increases

mist spreads

engine lighting reflects through the steam

This should make the launch feel physically enormous.

---

# CAMERA QUALITY

Use cinematic camera work.

Include:

wide establishing shot

rocket close-up

engine close-up

tower camera

ground camera

mission-control camera

tracking camera

long-range camera

onboard camera

orbit camera

During launch:

camera movement should respond to the actual rocket.

Use subtle physical camera shake.

Avoid excessive shake.

---

# SCALE

Scale is extremely important.

Make the rocket genuinely enormous.

Human-scale objects should make the rocket's size obvious.

Include:

people silhouettes

vehicles

doors

platforms

stairs

maintenance equipment

The rocket should tower above them.

---

# MISSION CONTROL — SPACE AESTHETIC

Mission control should feel like a sophisticated aerospace operations center.

Use:

large displays

trajectory visualization

telemetry

vehicle diagrams

orbital maps

department status

countdown

mission clock

weather

camera feeds

The UI should feel like a real flight-control system.

---

# SPACECRAFT INTERFACE

Telemetry should look technical.

Use:

monospace/technical typography

thin lines

small labels

graphs

instrument readouts

status indicators

trajectory visualization

orbital diagrams

Avoid huge cards.

Avoid generic SaaS components.

Avoid excessive rounded corners.

---

# AUDIO — SPACE EXPERIENCE

Audio must be cinematic and spatial.

Include:

facility ambience

HVAC

electrical hum

machinery

pumps

valves

hydraulics

radio chatter

engine startup

turbopump

ignition

engine combustion

low-frequency launch rumble

structural vibration

atmospheric roar

The sound should change based on:

camera distance

environment

rocket altitude

When the camera enters space:

REMOVE EXTERNAL ATMOSPHERIC SOUND.

Use appropriate spacecraft/interior sounds.

This distinction is important for realism.

---

# CINEMATIC LAUNCH

The launch must be the showcase sequence.

Imagine the following:

Night.

The aerospace facility is mostly dark.

The rocket stands illuminated against the sky.

Small facility lights are visible.

Mission control radio communications begin.

T-10.

Rocket systems activate.

Turbopumps spin up.

T-5.

Engine systems prepare.

T-3.

T-2.

T-1.

IGNITION.

A massive engine plume appears.

The launch pad is suddenly illuminated.

Smoke expands.

Water deluge activates.

Steam rises.

The ground vibrates.

The rocket begins moving.

The hold-down system releases.

The rocket slowly clears the launch mount.

Then acceleration increases.

The tower passes behind.

The camera tracks the rocket.

The rocket enters the atmosphere.

Clouds surround the vehicle.

It continues upward.

The atmosphere darkens.

The curvature of Earth becomes visible.

Then:

SPACE.

This entire sequence must be simulation-driven.

---

# NO CHEATING

Do NOT:

use a prerecorded launch video

use a fixed animation path

fake telemetry

randomize altitude

randomize fuel

display fake engineering values

use static planet images where a procedural solution is practical

The simulation state must control:

rocket position

velocity

acceleration

fuel

thrust

telemetry

VFX

camera behavior

mission events

---

# QUALITY OVER QUANTITY

I would rather have:

ONE spectacular launch facility

ONE spectacular rocket

ONE spectacular launch

ONE excellent mission-control system

than:

20 unfinished environments

50 placeholder models

100 generic screens.

Build the first vertical slice to an exceptionally high visual standard.

Then expand.

---

# FINAL QUALITY TEST

Before considering the visual system complete, open the application in the browser and evaluate it as if you were seeing it for the first time.

Ask:

"Does this look like a premium aerospace simulation?"

"Does it feel like space?"

"Does the rocket look physically enormous?"

"Does the launch feel powerful?"

"Does the environment feel alive?"

"Does the UI feel like mission control?"

"Do the materials look physically believable?"

"Does the Earth look beautiful?"

"Do the lighting and atmosphere feel cinematic?"

If the answer to any of these is NO:

DO NOT MOVE ON.

Improve the visual quality first.

The goal is not merely to make a functional website.

The goal is to create an **immersive professional 3D aerospace world inside the browser.**

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://mangalyan.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/424bdcb2-83ba-4bc9-87fd-f74a165c4b01).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
