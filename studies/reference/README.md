# Analytical and feasibility references

These two programs are preserved separately from the production JavaScript model:

- `02-feasibility.py`: the bounded, standard-library sagittal LIPM/equivalent-swing feasibility experiment used to choose the implementation scope. It writes its own `02-results.json` and four actual CSV traces next to the script.
- `05-reference-checks.py`: eleven independently authored analytic fixtures. These test mathematical reference examples, not the application.

Run from the repository root using Python 3.10+ (no packages/network needed):

```sh
python studies/reference/02-feasibility.py
python studies/reference/05-reference-checks.py
```

On the observed Windows host, `python3` also works. The programs were copied without algorithm changes from the research workstream and rerun here. The old header's scratch-directory command is historical; use the portable commands above.

The spike's phase sampling, selected candidate search and certificate conventions are fully visible in its source. Its failed trace has 5 ms resolution and contains a first-invalid sample. In contrast, the production contract requires a refined validity crossing and no physically claimed continuation beyond it. Do not conflate these two evidence tiers or use a result from one as an unexecuted result of the other.

All parameters are synthetic illustrative assumptions. No measured robot data, actual motor product ratings, physical falls, hardware tests or full articulated contact validation are provided by these programs. They have no runtime role in the browser application. The independent supervised-learning study, if inspected, is yet another explicitly distinct model under `studies/learning/`.
