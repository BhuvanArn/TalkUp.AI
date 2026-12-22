##
## Talkup Project, 2026
## TalkUp.AI
## Bake the three recruiter voice states for the French Pocket TTS model.
##
## Keep the prompts aligned with engine/personas.py VOICE_PROMPT_*.
## Sophie: built-in French female voice (estelle, CC0).
## Louis: catalog male voice charles (VCTK, CC-BY 4.0, see NOTICE).
## Marc: catalog male voice javert (CC0). Jean (EARS, CC-BY-NC) is not used.
## Marius glitched.
## Audio prompts need the gated voice-cloning weights, so the build stays
## on the public catalog.
##

from pathlib import Path

from pocket_tts import TTSModel, export_model_state

OUT = Path("/app/models/pocket")
VOICES = {
	"sophie.safetensors": "estelle",
	"louis.safetensors": "charles",
	"marc.safetensors": "javert",
}


def main() -> None:
	OUT.mkdir(parents=True, exist_ok=True)
	model = TTSModel.load_model(language="french")
	for filename, prompt in VOICES.items():
		state = model.get_state_for_audio_prompt(prompt)
		export_model_state(state, OUT / filename)
		print(f"exported {filename} from {prompt}", flush=True)


if __name__ == "__main__":
	main()
