// The copy-paste examples on "Use it anywhere". tools/e2e-keys.mjs runs the curl and Python ones as they stand here.
export const examples = ({ url, key }) => ({
  curl: `curl -sN ${url}/chat/completions \\
  -H "Authorization: Bearer ${key}" \\
  -H "Content-Type: application/json" \\
  -d '{"model": "vram", "stream": true,
       "messages": [{"role": "user", "content": "Say hello"}]}'
`,
  python: `# pip install openai
from openai import OpenAI

card = OpenAI(
    base_url="${url}",
    api_key="${key}",
    max_retries=80,  # keeps trying while your card starts
)
for part in card.chat.completions.create(
    model="vram",  # whatever is on your card
    messages=[{"role": "user", "content": "Say hello"}],
    stream=True,
):
    print(part.choices[0].delta.content or "", end="")
`,
});
