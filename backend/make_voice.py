"""Create the Macedonian voice clips and the matching phrases.json.

Only needed after changing a phrase. Requires internet: the phrases are sent
to Microsoft's online voice service. The finished game plays the saved files.

    python make_voice.py          creates missing or changed clips
    python make_voice.py --all    creates every clip again
"""
import asyncio
import json
import sys
from itertools import combinations
from pathlib import Path

import edge_tts

VOICE = "mk-MK-MarijaNeural"
FRONTEND = Path(__file__).parent.parent / "frontend"
CLIPS = FRONTEND / "public" / "voice"
PHRASES = FRONTEND / "src" / "phrases.json"

NAMES = {"up": "горе", "right": "десно", "down": "долу", "left": "лево"}
KEYS = {"up": "горната", "right": "десната", "down": "долната", "left": "левата"}
# English key names are written the way they sound, only for the voice.
SPOKEN = {"Space": "спејс", "Enter": "ентер", "Escape": "ескејп", "Backspace": "бекспејс"}
MAX_STEPS = 60


def spoken_text(text):
    for written, sound in SPOKEN.items():
        text = text.replace(written, sound)
    return text


def join_words(words):
    return words[0] if len(words) == 1 else ", ".join(words[:-1]) + " и " + words[-1]


def build_phrases():
    p = {
        "welcome": "Добредојде во играта Лавиринт со звук. Стави слушалки.",
        "mono_on_touch": "Моно режим. Звукот е ист во двете уши. Широкото копче на дното ти кажува каде е целта.",
        "press_start": "Притисни Space кога ќе сакаш да почнеш.",
        "press_start_touch": "Допри каде било на екранот кога ќе сакаш да почнеш.",
        "check_left": "Вака звучи кога звукот доаѓа од лево.",
        "check_right": "А вака звучи кога звукот доаѓа од десно.",
        "move_intro": "По мапата се движиш со стрелките.",
        "move_intro_touch": "По мапата се движиш со стрелките на екранот.",
        "practice_intro": "Сега пробај ги. Стрелките се долу десно на тастатурата: три во ред и една над нив. Ако веќе ги знаеш, притисни го најголемото копче, Space, за да ја прескокнеш вежбата.",
        "practice_right": "Притисни ја десната стрелка.",
        "practice_left": "Сега притисни ја левата стрелка.",
        "practice_up": "Сега притисни ја горната стрелка.",
        "practice_down": "Сега притисни ја долната стрелка.",
        "not_arrow": "Ова не е стрелка. Стрелките се долу десно на тастатурата: три во ред и една над нив.",
        "practice_done": "Одлично! Ги најде сите стрелки.",
        "rules_nav": "Следува упатството. Со десната стрелка одиш на следната реченица, а со левата се враќаш на претходната.",
        "rules_goal": "Во лавиринтот нешто испушта звук. Твоја задача е да стигнеш до него. Колку си поблиску, толку звукот е посилен.",
        "rules_right": "Кога целта е десно, звукот е во десното уво.",
        "rules_left": "Кога целта е лево, звукот е во левото уво.",
        "rules_up": "Кога целта е горе, вториот тон е повисок.",
        "rules_down": "Кога целта е долу, вториот тон е понизок.",
        "rules_step": "Вака звучи чекор.",
        "rules_wall": "А вака звучи ѕид. Таму нема пат.",
        "rules_keys": "Две копчиња со букви имаат мали испапчени цртички. Десното, Ј, ти кажува каде е слободно и каде е целта. Левото, Ф, ги гаси и ги вклучува насоките. Space ја повторува последната порака. Нема брзање и не можеш да изгубиш.",
        "rules_restart": "Копчето Escape, горе лево на тастатурата, ги повторува насоките за рундата. Ако го притиснеш два пати по ред, се враќаш на самиот почеток.",
        "rules_restart_touch": "Копчето на врвот од екранот ги повторува насоките за рундата. Ако го допреш два пати по ред, се враќаш на самиот почеток.",
        "level_1": "Ниво еден. Во лавиринтот има ѕвонче.",
        "level_2": "Ниво два. Лавиринтот е поголем, а во него има будилник.",
        "level_3": "Ниво три. Лавиринтот е уште поголем, а во него се изгуби маче.",
        "level_4": "Ниво четири, последно. Во лавиринтот има телефон.",
        "sound_bell": "Ова е звукот на ѕвончето што треба да го најдеш.",
        "sound_clock": "Ова е звукот на будилникот што треба да го најдеш.",
        "sound_kitten": "Ова е звукот на мачето што треба да го најдеш.",
        "sound_phone": "Ова е звукот на телефонот што треба да го најдеш.",
        "round_start": "Може да започнеш со рундата. Со среќа!",
        "perfect": "Го најде најкраткиот пат!",
        "improved": "Ова е твојот најдобар резултат досега!",
        "next": "Притисни Enter за следното ниво.",
        "finished": "Ги помина сите нивоа! Притисни Enter за нова игра.",
        "voice_off": "Насоките се изгаснати. Притисни Ф за да ги вклучиш.",
        "voice_on": "Насоките се вклучени.",
        "mono_on": "Моно режим. Звукот е ист во двете уши. Копчето Ј ти кажува каде е целта.",
        "mono_off": "Стерео режим. Звукот доаѓа од лево или од десно.",
        "error": "Лавиринтот не се вчита. Провери дали програмата работи и притисни Enter.",
        "ctl_speech": "Јачина на говорот. Менувај со лева и десна стрелка. Escape те враќа во играта.",
        "ctl_effects": "Јачина на звуците. Менувај со лева и десна стрелка. Escape те враќа во играта.",
        "back": "Назад во играта.",
        "steps_many": f"Браво! Ја најде целта за повеќе од {MAX_STEPS} чекори.",
    }
    # Used in place of the phrase with the same name when playing by touch.
    p.update({
        "practice_intro_touch": "Сега пробај ги. Стрелките се во долната половина од екранот: три во ред и едно над нив. Под нив, на самото дно, има уште еден ред. Ако веќе ги знаеш, притисни во средината на дното за да ја прескокнеш вежбата.",
        "rules_keys_touch": "Кога ќе почне играта, на дното од екранот има едно широко копче. Тоа ти кажува каде е слободно и каде е целта. Можеш и да повлечеш со прст во насоката во која сакаш да одиш. Нема брзање и не можеш да изгубиш.",
        "next_touch": "Притисни го широкото копче на дното за следното ниво.",
        "finished_touch": "Ги помина сите нивоа! Притисни го широкото копче на дното за нова игра.",
        "voice_off_touch": "Насоките се изгаснати. Притисни го истото копче за да ги вклучиш.",
        "error_touch": "Лавиринтот не се вчита. Провери дали програмата работи на компјутерот и притисни го копчето на дното.",
    })
    for wanted in NAMES:
        for pressed in NAMES:
            if wanted == pressed:
                p[f"correct_{wanted}"] = f"Точно, ова е {NAMES[wanted]}!"
                continue
            if {wanted, pressed} == {"left", "right"}:
                hint = f"{KEYS[wanted].capitalize()} е на другата страна, две копчиња подалеку."
            elif wanted == "up":
                hint = "Горната е сама, над средната од трите во ред."
            elif wanted == "down":
                hint = "Долната е во средината на трите во ред."
            else:
                hint = f"{KEYS[wanted].capitalize()} е прва {'од десната' if wanted == 'right' else 'од левата'} страна во долниот ред."
            p[f"wrong_{wanted}_{pressed}"] = f"Ова е {NAMES[pressed]}. {hint}"

    order = ["up", "right", "down", "left"]
    for count in range(1, 4):
        for combo in combinations(order, count):
            p["open_" + "_".join(combo)] = f"Слободно е {join_words([NAMES[d] for d in combo])}."
    p["open_up_right_down_left"] = "Слободно е на сите страни."

    for name in order:
        p[f"goal_{name}"] = f"Целта е право {NAMES[name]}."
    for vertical in ("up", "down"):
        for side in ("right", "left"):
            p[f"goal_{vertical}_{side}"] = f"Целта е {NAMES[vertical]} и {NAMES[side]}."

    for n in range(1, MAX_STEPS + 1):
        word = "чекор" if n % 10 == 1 and n != 11 else "чекори"
        p[f"steps_{n}"] = f"Браво! Ја најде целта за {n} {word}."
    return p


async def main():
    phrases = build_phrases()
    try:
        previous = json.loads(PHRASES.read_text(encoding="utf-8"))
    except FileNotFoundError:
        previous = {}
    CLIPS.mkdir(parents=True, exist_ok=True)
    todo = [
        key for key, text in phrases.items()
        if "--all" in sys.argv or previous.get(key) != text or not (CLIPS / f"{key}.mp3").exists()
    ]
    limit = asyncio.Semaphore(4)

    async def create(key):
        # Written under another name first, so a failed download leaves no broken clip.
        temporary = CLIPS / f"{key}.part"
        async with limit:
            for attempt in range(3):
                try:
                    await edge_tts.Communicate(spoken_text(phrases[key]), VOICE).save(str(temporary))
                    break
                except Exception:
                    if attempt == 2:
                        raise
                    await asyncio.sleep(2)
        temporary.replace(CLIPS / f"{key}.mp3")

    await asyncio.gather(*(create(key) for key in todo))
    for clip in CLIPS.glob("*.mp3"):
        if clip.stem not in phrases:
            clip.unlink()
    PHRASES.write_text(json.dumps(phrases, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"{len(todo)} clips created, {len(phrases)} phrases in total")


if __name__ == "__main__":
    asyncio.run(main())