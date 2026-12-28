#!/usr/bin/env python3
"""Turns a shot list into prompts for an AI image model and an AI video model, and checks them first.

  python3 tools/prompts.py examples/<film>/prompts.json        -> examples/<film>/out/prompts.md

Why a script: the same words must come back in every prompt, letter for letter. That keeps a person and a place the same
from shot to shot. The script also finds the mistakes that waste credits. It uses no model and no internet.
"""
import json
import re
import sys
from pathlib import Path

# Clip lengths in seconds that the makers give (see "Sources" in RECIPE.md). Look again before you use a new model.
MODELS = {
    "any": (3, 12),
    "seedance-2.5": (4, 30),
    "kling-3": (3, 15),
    "veo-3.1": (4, 8),
}
VEO = (4, 6, 8)
MOVES = {
    "push in": r"push(es|ing)?[- ]in|dolly in|creeps? (in|closer|forward)|moves? closer",
    "pull back": r"pull(s|ing)?[- ](back|out)|dolly out|moves? away",
    "pan": r"\bpan(s|ning)?\b",
    "tilt": r"\btilt(s|ing)?\b",
    "track": r"\btrack(s|ing)?\b|follows?|slides?",
    "orbit": r"\borbit(s|ing)?\b|circles?|\barc(s|ing)?\b",
    "crane": r"\bcrane(s)?\b|rises?|lowers?",
    "zoom": r"\bzoom(s|ing)?\b",
}
VAGUE = r"\b(beautiful|epic|stunning|amazing|masterpiece|breathtaking|emotional|sad|lonely|happy|nostalgic|dreamy|magical|perfect|8k|4k|ultra[- ]?hd|award[- ]winning|trending)\b"
COPY = r"in the style of|inspired by|as seen in|\b(studio|director|directed by|anime by|art by|from the (film|movie|show|series|game))\b"


def names_in(text, known):
    """Words with a capital in the middle of a sentence that are not in the character list."""
    found = set()
    for sentence in re.split(r"[.!?:]\s+|\n", text):
        for word in re.findall(r"(?<=\s)([A-Z][a-z]{2,})", sentence):
            if word not in known:
                found.add(word)
    return found


def check(film):
    problems = []
    say = lambda where, what: problems.append(f"{where}: {what}")
    low, high = MODELS.get(film.get("model", "any"), MODELS["any"])
    people = {c["name"]: c["sheet"] for c in film.get("characters", [])}
    known = {w for n in people for w in n.split()} | {w for p in film.get("places", {}) for w in p.split()} | {"Japanese", "European", "Shot"}
    everything = [("style", film["style"])] + [(f"character {n}", s) for n, s in people.items()] + [(f"place {n}", s) for n, s in film.get("places", {}).items()]
    shots = film["shots"]
    for i, shot in enumerate(shots):
        where = f"shot {i + 1} ({shot['name']})"
        everything.append((where, ". ".join(str(shot.get(k, "")) for k in ("size", "action", "air", "light", "camera", "starts", "ends"))))
        moves = [m for m, pattern in MOVES.items() if re.search(pattern, shot.get("camera", ""), re.I)]
        if len(moves) > 1:
            say(where, f"the camera has {len(moves)} moves ({', '.join(moves)}). Keep one.")
        if not moves and not re.search(r"still|static|locked|does not move", shot.get("camera", ""), re.I):
            say(where, "say what the camera does, or that it stands still.")
        if len(re.findall(r"\bthen\b", shot["action"])) > 1:
            say(where, "more than two steps in one clip. Split it into two shots.")
        if not low <= shot["seconds"] <= high:
            say(where, f"{shot['seconds']} s. {film.get('model', 'any')} makes clips from {low} to {high} s.")
        if film.get("model") == "veo-3.1" and shot["seconds"] not in VEO:
            say(where, "veo-3.1 makes clips of 4, 6 or 8 s. Choose the next longer one and cut it in film.json.")
        for name in shot.get("who", []):
            if name not in people:
                say(where, f"{name} has no character sheet.")
        if shot.get("place") and shot["place"] not in film.get("places", {}):
            say(where, f"the place \"{shot['place']}\" is not described in \"places\".")
        if not shot.get("ends"):
            say(where, "write how the clip ends. Without an end the model keeps inventing movement.")
        if shot.get("join") == "continue" and i and shot.get("starts") != shots[i - 1].get("ends"):
            say(where, "it continues the shot before it, so \"starts\" must be the same words as the \"ends\" of that shot.")
        if i and shot.get("size") == shots[i - 1].get("size") and shot.get("place") == shots[i - 1].get("place") and shot.get("join") != "continue":
            say(where, "same size and same place as the shot before. The cut will look like a jump. Change the size or the side.")
    for where, text in everything:
        if hit := re.search(COPY, text, re.I):
            say(where, f"\"{hit[0]}\" points at somebody's work. Describe the line, the colour and the light instead.")
        if hits := {h.lower() for h in re.findall(VAGUE, text, re.I)}:
            say(where, f"{', '.join(sorted(hits))}: a camera cannot see that. Write what one can see.")
        if hits := names_in(text, known):
            say(where, f"{', '.join(sorted(hits))}: a real person, brand, film or show? Then take it out.")
        if re.search(r"\b(no|without|don't|avoid)\b", text, re.I):
            say(where, "write what is there, not what is missing. Models often draw the thing you forbid.")
    return problems


def write(film):
    people = {c["name"]: c["sheet"] for c in film.get("characters", [])}
    places = film.get("places", {})
    out = [f"# {film['title']}: prompts", "", "Made by tools/prompts.py. Change prompts.json, not this file.", ""]
    tail = f"{film['style']} Vertical 9:16 picture. The upper third stays calm, for words that are added later. The picture has clean surfaces and signs with plain shapes."
    if people:
        out += ["## 1. One master picture for each person", "", "Make four, keep one. Use it as the reference picture in every shot with this person.", ""]
        for name, sheet in people.items():
            out += [f"**{name}**", "", "```text", f"Character sheet. {sheet} Full body, standing, neutral pose, plain light grey background, even light. Beside it the same person from behind and a close picture of the head. {film['style']}", "```", ""]
    if places:
        out += ["## 2. One master picture for each place", ""]
        for name, text in places.items():
            out += [f"**{name}**", "", "```text", f"Empty place, nobody in it. {text} {tail}", "```", ""]
    out += ["## 3. The shots", "", "For each shot: make the still first. Go on to the clip only when the still is right, because a still costs much less.", ""]
    for i, shot in enumerate(film["shots"], 1):
        who = " ".join(people.get(n, "") for n in shot.get("who", []))
        where = places.get(shot.get("place"), "")
        size = shot.get("size", "")
        ends = f" At the end: {shot['ends']}" if shot.get("ends") else ""  # check() asks for a missing one
        still = f"{size[:1].upper()}{size[1:]}. {shot.get('starts', '')} {who} {where} {shot.get('light', '')} {tail}"
        clip = f"{shot['action']} {shot.get('air', '')} {shot.get('camera', '')} {shot.get('light', '')}{ends}"
        refs = ", ".join([*(f"the master picture of {n}" for n in shot.get("who", [])), *([f"the master picture of {shot['place']}"] if shot.get("place") else [])]) or "none"
        out += [f"### {shot['name']} ({shot['seconds']} s)", "", f"Reference pictures: {refs}.", ""]
        if shot.get("join") == "continue":
            out += ["First frame: the last frame of the shot before it.", ""]
        out += ["Still:", "", "```text", re.sub(r"\s+", " ", still).strip(), "```", "", "Clip, with the still as the first frame:", "", "```text", re.sub(r"\s+", " ", clip).strip(), "```", ""]
        words = len(clip.split())
        if words > 110:
            out += [f"This clip prompt has {words} words. Try a shorter one first.", ""]
    out += ["## 4. Look before you accept a clip", "", "2 points = right, 1 = small mistake, 0 = wrong. Keep a clip with 10 or more of 12 and no 0. Repair one thing at a time.", "",
            "| | Points |", "|---|---|", *(f"| {q} | |" for q in ("Same person: hair, eyes, clothes, bag", "Same place and same light as the master picture", "Hands, feet and faces are whole", "One camera move, and slow", "The clip ends the way the prompt says", "Nothing extra: letters, logos, people, objects that change")), ""]
    return "\n".join(out)


def main():
    path = Path(sys.argv[1])
    film = json.loads(path.read_text(encoding="utf-8"))
    problems = check(film)
    out = path.parent / "out" / "prompts.md"
    out.parent.mkdir(exist_ok=True)
    out.write_text(write(film), encoding="utf-8")
    print(f"{len(film['shots'])} shots, {sum(s['seconds'] for s in film['shots'])} s -> {out}")
    print("\n".join(f"- {p}" for p in problems) if problems else "No problems found.")
    sys.exit(1 if problems else 0)


if __name__ == "__main__":
    main()
