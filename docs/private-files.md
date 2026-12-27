# Keep your recordings on several computers

Audio and private notes are not in this repository. This keeps them in a **second, private** repository, laid over the same folder. After a sync every computer has all of it, also offline.

You need [Git LFS](https://git-lfs.com/): `winget install GitHub.GitLFS`, on Linux `sudo apt install git-lfs`.

## First computer

1. Create an empty **private** repository, on GitHub or anywhere else.
2. Connect and send:

   ```bash
   npm run private setup https://github.com/YOU/YOUR-PRIVATE-REPO.git
   npm run private sync
   ```

## Every other computer

Clone this repository, then:

```bash
npm run private setup https://github.com/YOU/YOUR-PRIVATE-REPO.git
```

The recordings are now in their folders. Stopped halfway? `npm run private restore` goes on.

## Every day

| Command | Does |
|---|---|
| `npm run private sync` | Saves your changes, takes those from elsewhere, sends the result |
| `npm run private` | Shows what is new, changed or missing |
| `npm run private restore` | Puts missing files back, finishes a stopped download |

- **It holds** what `.gitignore` keeps out of `voices/`, `narrations/` and the `_jookoi-` folders.
- **It does not hold** `output/`, the engine and the models.
- **Many files missing?** `sync` stops and asks, so an empty folder never empties the repository.

> [!NOTE]
> Making audio needs Windows and an NVIDIA card. A computer without them can still edit scripts and voices.
