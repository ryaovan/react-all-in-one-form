# Changelog

All notable changes to this project. Generated from [Conventional Commits](https://www.conventionalcommits.org) by [git-cliff](https://git-cliff.org).


## [0.2.0](https://github.com/ryaovan/react-all-in-one-form/compare/v0.1.4...v0.2.0) - 2026-12-19

### ⚠️ Breaking changes

- **deps:** Make zod a peer dependency. Zod (^4.0.0) is no longer installed automatically. Add it to your app's dependencies.

### 🚀 Features

- **react:** Manage focus and announce steps in FlowForm ([290df39](https://github.com/ryaovan/react-all-in-one-form/commit/290df3995e0dcf94cdc34deaa89dce9e230165d3))
- Save drafts and resume them on the right step ([62a8c4d](https://github.com/ryaovan/react-all-in-one-form/commit/62a8c4d578f855250c259aee21c6a2e4255ab3ac))
- Add useFlowSections for section navs, and forward goToStep ([9917c31](https://github.com/ryaovan/react-all-in-one-form/commit/9917c3157441294d89fda57068d08479af9a9934))

### 🐛 Bug fixes

- **config:** Reject invalid regex patterns and steps that loop back ([30bb68e](https://github.com/ryaovan/react-all-in-one-form/commit/30bb68ec6d7d4ab3a85fa5f1be6d03ff2f5e8537))

### 📚 Documentation

- **readme:** List everything the toolkit includes ([ad2174a](https://github.com/ryaovan/react-all-in-one-form/commit/ad2174aa127e44776186de6f7589aed22996f404))
- **playground:** Add a fast-forward-to-review demo ([ca0c40f](https://github.com/ryaovan/react-all-in-one-form/commit/ca0c40fa63d5bae4e9b35a7e1648a16168f4118f))
- **readme:** Show what's included as a table ([cc3a916](https://github.com/ryaovan/react-all-in-one-form/commit/cc3a916ad8c5c91b15fcb58a4e435885920173c6))
- **playground:** Add a section nav bar above the form ([ce8fd74](https://github.com/ryaovan/react-all-in-one-form/commit/ce8fd74951c0a7834f90f7f38ae0b3df9f7334b2))
- **playground:** Switch the section nav to a select ([63b652d](https://github.com/ryaovan/react-all-in-one-form/commit/63b652d95402b134085f767b9995e73ef8fc7b7f))
- **playground:** Build the section select on useFlowSections ([15cfade](https://github.com/ryaovan/react-all-in-one-form/commit/15cfadeed98b3c247d03c1733e31c217c2c080c7))

### 📦 Build and dependencies

- **deps:** Make zod a peer dependency ([656b66b](https://github.com/ryaovan/react-all-in-one-form/commit/656b66b2aedc30dd0fd5ae92962ba83dd170e7eb))


## [0.1.4](https://github.com/ryaovan/react-all-in-one-form/compare/v0.1.3...v0.1.4) - 2026-12-19

### Other changes

- Publish with npm trusted publishing only ([e7c51a3](https://github.com/ryaovan/react-all-in-one-form/commit/e7c51a39065a6a0640e665ba39447696484ca405))


## [0.1.3](https://github.com/ryaovan/react-all-in-one-form/compare/v0.1.2...v0.1.3) - 2026-12-19

### Other changes

- Ignore Claude Code worktrees in vitest, eslint, prettier and git ([08ae767](https://github.com/ryaovan/react-all-in-one-form/commit/08ae767a4323e3a1f1879dab08ad5fd6f823a8fb))


## [0.1.1](https://github.com/ryaovan/react-all-in-one-form/compare/v0.1.0...v0.1.1) - 2026-12-19

### Other changes

- Register a file component and submit with toFormData ([11ea4b2](https://github.com/ryaovan/react-all-in-one-form/commit/11ea4b24203070933a3e13da66f30833a0e41b97))
- Don't let a stalled git push hang the job ([4d926a4](https://github.com/ryaovan/react-all-in-one-form/commit/4d926a453f7a01fe91a010e793be87b9b1109d73))


## [0.1.0](https://github.com/ryaovan/react-all-in-one-form/releases/tag/v0.1.0) - 2026-12-19

### Other changes

- Initial commit ([04874d8](https://github.com/ryaovan/react-all-in-one-form/commit/04874d873c6d916e2519896d11cc823dd6e58491))
- Add example JSON form config and document config shape ([44d454e](https://github.com/ryaovan/react-all-in-one-form/commit/44d454ea83d5a0ce8b979e2a968218dbbade5808))
- Add TypeScript package: Zod config schema, flow engine, React hooks, input masking ([6af6b13](https://github.com/ryaovan/react-all-in-one-form/commit/6af6b136c49196ca52d50b290277de22d967ed9a))
- Rename package to react-all-in-one-form ([ebb2bf5](https://github.com/ryaovan/react-all-in-one-form/commit/ebb2bf5e6c1f32c7ee31318eb3ef7b41cf0ce78f))
- Add .nvmrc pinning Node 26 (current LTS) ([8c6b6a8](https://github.com/ryaovan/react-all-in-one-form/commit/8c6b6a8d7a51c004c20712db835b709771982a6e))
- Add ESLint and Prettier, format the codebase ([3b38963](https://github.com/ryaovan/react-all-in-one-form/commit/3b389633a9e9c3b2e4d0e3dd39af7a465311b8da))
- Allow placeholder on select fields; let it override mask hints ([ff739f9](https://github.com/ryaovan/react-all-in-one-form/commit/ff739f9fc16bee3c35346da0684f40b82cd1b914))
- Add flow visualizer and playground ([d7070ca](https://github.com/ryaovan/react-all-in-one-form/commit/d7070cad042fc968b79d67c805bd5c2332cda913))
- Add FlowManagerProvider: config-driven rendering with your input components ([3392774](https://github.com/ryaovan/react-all-in-one-form/commit/3392774b77d37c65bb89f24fe3fdf98b626d840a))
- Fix CSS import type errors under TypeScript 6 ([c0522d7](https://github.com/ryaovan/react-all-in-one-form/commit/c0522d7467c6859af67379b7bae1345ec9f81df7))
- Restyle playground with shadcn/ui, Base UI and Tailwind (Atom One Dark) ([ca40d32](https://github.com/ryaovan/react-all-in-one-form/commit/ca40d329ebfc8fe6f932f52f8b8e73910995fdff))
- Add "file" field type ([f3bcb22](https://github.com/ryaovan/react-all-in-one-form/commit/f3bcb22a8ab9664608e8ea56a5a455e8876acb07))
- Link package to the renamed GitHub repo ([28533bf](https://github.com/ryaovan/react-all-in-one-form/commit/28533bf1f4b3d4c2a3520174cdc9d73e2ea3a0c8))
- Prepare for npm publish ([98ea7d0](https://github.com/ryaovan/react-all-in-one-form/commit/98ea7d01fd2560992c357ee4584112a6e0d28b4f))
- Add CI and npm release workflows ([2bf132d](https://github.com/ryaovan/react-all-in-one-form/commit/2bf132db1f537cd4371a06d85bbf6997c782ec4b))
- Publish with the NPM_TOKEN secret ([00a6813](https://github.com/ryaovan/react-all-in-one-form/commit/00a68130203d45a65431b67d5b7e53f1f6f1e021))
- Release workflow: manual bump trigger and GitHub Releases ([c2876db](https://github.com/ryaovan/react-all-in-one-form/commit/c2876db7a7d4bc35e63448b4b99acbc6936e8079))



