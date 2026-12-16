"""Run a staged NeDO recipe with its reviewed assets and model checkpoint."""
from pathlib import Path
import sys

try:
    import yaml
except ModuleNotFoundError as error:
    if error.name != "yaml":
        raise
    raise SystemExit("GameBrain NeDO recipe: Install PyYAML in the configured NeDO Python environment before running a cloth recipe.") from None


def validate_recipe(recipe):
    plan = recipe / "plan.yaml"
    settings = yaml.safe_load(plan.read_text(encoding="utf-8"))
    if not isinstance(settings, dict) or "base_config" not in settings:
        raise ValueError("The NeDO recipe needs a base_config in plan.yaml.")

    for key in ("base_config", "sequence"):
        if key not in settings:
            continue
        value = settings[key]
        if not isinstance(value, str) or Path(value).is_absolute():
            raise ValueError("The base configuration and sequence must be inside the recipe.")
        target = (recipe / value).resolve()
        if not target.is_relative_to(recipe) or not target.exists():
            raise ValueError("The base configuration and sequence must exist inside the recipe.")
    return plan


def main():
    source, recipe, weights, output = (Path(path).resolve() for path in sys.argv[1:])
    try:
        plan = validate_recipe(recipe)
    except (ValueError, OSError, yaml.YAMLError) as error:
        msg = str(error) if isinstance(error, ValueError) and not isinstance(error, UnicodeError) else "The NeDO plan is unreadable."
        print(f"GameBrain NeDO recipe: {msg}", file=sys.stderr)
        return 2

    sys.path.insert(0, str(source))
    from infer import run_rollout

    run_rollout(plan, weights, output)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
