# Big open models on Colab

`run_open_models.py` does everything: installs llama.cpp (conda-forge build 13636), downloads each model, asks about every photo, and writes answers as they arrive. Plain Python, nothing to install first.

    python3 run_open_models.py --photos ../photos --prompt ../prompt-one-look.txt --out answers --limit 3
    python3 run_open_models.py --photos ../photos --prompt ../prompt-one-look.txt --out answers

Start with `--limit 3` and read the three answers. Then run the second line. Rerunning it resumes.

| Order | Name | Model and license | Card | Download | Rough time for 102 photos |
|---|---|---|---|---|---|
| 1 | `qwen4-think` | Qwen4 35B, thinking on, Apache 2.0 | A100 | 36 GB | 30 to 90 min |
| 2 | `glimmer-think` | Muse Glimmer 1.5 30B, thinking on, Apache 2.0 | A100. An L4 should fit it but be several times slower | 17 GB | 30 to 120 min |
| 3 | `qwen4-fast` | Qwen4 35B, thinking off | A100 | none, same files | under 15 min |

Times are guesses, not measurements. If they hold, all three use about 15 to 40 units on an A100. To run one, add `--only qwen4-think`. The disk needs about 60 GB free.

**Results:** `answers/NAME.jsonl`, one line per photo. Copy the folder to `findings/model-test/answers/` in the project files after each model, not only at the end. The "Find where any photo was taken" thread scores them.

**If it fails**
- "The server stopped while loading": read `/content/work/NAME.log`. If memory ran out, add `--jobs 2`.
- Many answers are missing and `completion_tokens` is at the limit: the model thought for too long. Add `--max-tokens 24000 --jobs 2` and rerun, which retries only the missing ones.

## Second job: stronger matchers

`compare_matchers.py` compares pairs of pictures with three stronger matchers. Run it after the first job, on the same card.

    python3 compare_matchers.py --pairs ../pairs.tar --out matches --limit 5
    python3 compare_matchers.py --pairs ../pairs.tar --out matches

`pairs.tar` holds about 2,500 pairs and no locations. Rerunning resumes.

| Order | Name | Model and license |
|---|---|---|
| 1 | `loma` | LoMa, MIT |
| 2 | `romav2` | RoMa v2, MIT, with Meta's DINOv3 inside |
| 3 | `master` | MASt3R, non-commercial, private test only |

LoMa and MASt3R were checked on one pair on a plain processor. RoMa v2 needs more memory than that machine had, so check it with `--limit 5`. The guess is 15 to 60 minutes on an A100. If it looks like much more than that, run only `--models loma romav2`.

**Results:** the script packs everything into `matches.tar`. Copy it to `findings/model-test/matches.tar`.

## When everything is done

Disconnect the machine when done so it stops using units. Please report the card, the time per model, and any photos that failed.
