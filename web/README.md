# React + TypeScript + Vite

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

## Expanding the ESLint configuration

If you are developing a production application, we recommend updating the configuration to enable type-aware lint rules:

```js
export default tseslint.config({
  extends: [
    // Remove ...tseslint.configs.recommended and replace with this
    ...tseslint.configs.recommendedTypeChecked,
    // Alternatively, use this for stricter rules
    ...tseslint.configs.strictTypeChecked,
    // Optionally, add this for stylistic rules
    ...tseslint.configs.stylisticTypeChecked,
  ],
  languageOptions: {
    // other options...
    parserOptions: {
      project: ['./tsconfig.node.json', './tsconfig.app.json'],
      tsconfigRootDir: import.meta.dirname,
    },
  },
});
```

## Vercel deployment

The web part of our project is deployed on Vercel. Vercel is an american cloud application company.

This way, we have access to free automatic deployments that are fast and that we can monitor easily.

The main branch for example will be deployed to : https://talk-up-ai.vercel.app everytime there is a new commit pushed on it.
Preview deployements will also be made whenever a Pull Request is created

### Two Vercel projects

The web app lives in two Vercel projects of the `talkups-projects-b87b95a0` team:

| Project | Serves | API it must call |
|---------|--------|------------------|
| `talk-up-ai-prod` | Production (`https://talkupai.online`) | `https://api.talkupai.online` |
| `talk-up-ai-dev` | Preview deployments, including the `staging` branch (`https://talk-up-ai-dev-git-staging-talkups-projects-b87b95a0.vercel.app`) | `https://staging-api.talkupai.online` |

How the API URL is picked (`getBackendUrl` in `src/config/env.ts`) on a Preview deployment:

- the branch has a PR number (Vercel PR id, or a branch name starting with `<number>-`): the PR backend `https://backend-talkupai-pr-<n>.up.railway.app`;
- otherwise (for example `staging`): `VITE_BASE_URL_PRODUCTION`, and if it is unset, the **production** API `https://api.talkupai.online`.

So `talk-up-ai-dev` must set `VITE_BASE_URL_PRODUCTION=https://staging-api.talkupai.online` for the **Preview** environment. Without it, `staging` and every branch without a PR number call the production API, which refuses their origin (CORS).

The API allows the Vercel URLs of our team (both projects) through its CORS check (`server/src/common/utils/corsOrigin.ts`).

To deploy locally you just need to use the command : `vercel`. A preview url will be created for you to test your changes.

First time users will have to login to the vercel account. For that, you can use the command `vercel login` and then follow on the website with our contact email adress `contact.talkup.ai@gmail.com`
