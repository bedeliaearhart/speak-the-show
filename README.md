# Downbeat

Say a show out loud and get real rentable gear, a real budget and production checks, placed in a real room, then walk it at true scale in phone AR.

Built solo by Amelia Warren at MOLTEN (a16z LA Tech Week, xTribe, Inglewood), Saturday October 17, 2026.

Live: https://molten-stage.vercel.app

## What it does

1. You describe a show by voice (ElevenLabs voice agent or browser speech) or by typing.
2. Claude picks quantities from a catalog of real gear and writes a short walkthrough.
3. The page computes the layout, checks, cable schedule and budget from the catalog, never from the model.
4. You see it four ways: a true-scale 3D model, phone AR, a 2.5D plan view, and an ArcGIS 3D scene at the venue on floor 2.
5. A Specs toggle shows size, weight and power on each piece.

Checks: projector throw against room depth, image brightness against room light, ceiling clearance, power circuits, standing capacity, and height above ground (floor elevation plus item height).

## Saving and sharing

- Save show asks for a Career Navigator sign-in the first time. After that each change saves by itself.
- Shows live in one private table beside the gear list. The page never talks to the database directly: `api/shows.js` calls functions that check the owner.
- The private link opens `show.html`. It shows the stage, dates and size. It never shows the venue address or the description, and shows prices only when the owner includes them. Switching the link off kills it, and switching it on again makes a new one.
- Until a change is saved, a copy stays in that browser, so a refresh or a lost connection does not lose it.
- Extra spaces are saved as names only. The plan still covers one space.

## What is real and what is not

- AR is aligned by hand to a taped spike mark, unanchored to GPS. GPS anchoring needs a native app (ArcGIS WorldScaleSceneView or Niantic VPS).
- The 8 build items (deck, truss, scrim, backdrop, projector, lens, speaker, wash) can come from the gear list when the server has `GEAR_URL` and `GEAR_KEY` set. Otherwise the page uses the built-in catalog, typed in by hand from the manufacturer sheets and public rental listings it names.
- Prices are still the public listings and campus rate sheets named in the catalog, and need a real quote. Show-grade gear and HOLOGAUZE are quote only.
- The scrim price is a generic white scrim listing standing in for holo gauze.
- Brightness is lumens over image area against the room light you enter, before screen gain.
- Power uses the 80 percent rule on 20 A circuits. An electrician confirms the real circuits.
- Capacity uses the IBC standing factor (5 sq ft per person). The fire marshal sets the real number.
- Floor load on an upper floor is not checked. A structural engineer signs off.
- 3D shapes are simplified stand-ins at true size.
- The map position of the room is approximate.

## Stack and credits

- Hosting and functions: Vercel
- Language model: Claude API (Anthropic), Haiku-class model
- Voice agent: ElevenLabs Conversational AI
- Map: ArcGIS Maps SDK for JavaScript (Esri), with a MapLibre GL JS and OpenFreeMap fallback
- 3D and AR: three.js and Google model-viewer
- Gear data: L-Acoustics, QSC, Epson, Global Truss, Genie, Chauvet, Da-Lite spec sheets; rental listings from rentforevent.com, rentals.magicsnow.com, musson.com; rate sheets from the University of Washington HUB and Colorado College
- Code written during the event with help from Claude Code (Anthropic).

## Run the tests

```bash
node --test
```
