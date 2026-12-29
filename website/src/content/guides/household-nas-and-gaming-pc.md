Run Eugene's API endpoint and Workbench 24/7 on an always-on NAS or Unraid server while your gaming PC's GPU does the heavy lifting — with individual logins for everyone in the house and optional cloud failover when you pause the GPU to play a game.

## 1. Put the control plane on your NAS or Unraid server

The container holds the console, the control root, the gateway API, and Workbench on a machine that stays on all the time.

1. Follow [Install with Docker / NAS](/install#docker) (or use the [Unraid template](https://github.com/eugene-plexus/eugene-plexus/blob/main/installers/unraid/eugene-plexus.xml)) to start the control-plane container on your server.
2. Open the NAS console (for example `http://NAS-IP:8279/`), choose and save your install passphrase, and set `/models` as the model folder.
3. Under **Settings → Access & security**, set the NAS machine's **Advertise address** to the address you use in your browser (such as `http://NAS-IP:8279`) so your gaming PC can reach the Library.

## 2. Join your gaming PC as the GPU worker

Your gaming desktop runs the inference engine locally on its GPU while the NAS stays the single front door for every app and browser in the house.

1. On the NAS console, open **Machines → Add a node** and enter your NAS's control root URL (for example `http://NAS-IP:8283`).
2. Press **Make a join token**, copy the Windows (or Linux) command, and run it on your gaming PC. See [Add another machine to your install](/guides/add-a-machine) for details.
3. On Windows, the installer registers a background service and adds the **Eugene Plexus** tray icon so you can pause and resume inference in one click before launching a game.
4. Check **Machines** in the NAS console to confirm your gaming PC shows as **reachable**.

## 3. Check VRAM fit and launch a model on the gaming PC

1. Open **Library → Discover** in the NAS console.
2. At the top right, pick your gaming PC as the **score & launch on** target. Eugene scores models against that card's real VRAM and system RAM at your chosen context length before you download.
3. Press **Download and run** (or **Run** for models already in your folder). Once ready, the NAS gateway routes requests to your gaming PC automatically.

## 4. Choose what happens when you launch a game

Before you start a game, right-click the **Eugene Plexus** tray icon on your gaming PC and pause inference (or press **Stop** on the model in **Backends** from any browser) to free VRAM immediately.

You decide per route what happens while your gaming PC is paused or off:

- **Fail over to a cloud backup (recommended for households):** Open **Backends → Add an external backend** and connect a cloud account such as OpenRouter, Gemini, OpenAI, or Anthropic ([the provider guide](/guides/add-a-provider)). Under **Gateway → Routing**, place your local model first and the cloud model as the next tier. When your gaming PC is paused, household chats fail over seamlessly to the cloud model and switch back when you resume.
- **Stay strictly local-only:** Leave no cloud fallback on the route — or mark a client key **local-only**. Requests fail closed instead of leaving your network.

## 5. Give everyone in the house their own Workbench login

1. On the NAS console, open **Apps**, choose your NAS machine under **install on**, and press **Install** on **Workbench** ([Install Workbench](/guides/install-workbench)).
2. Open **People → Add a person** and create an account for each household member with access to **Workbench** ([Add people and name administrators](/guides/add-people-and-administrators)).
3. Share the Workbench address on your home Wi-Fi or Tailscale network ([Open from your phone](/guides/use-it-from-your-phone)), or put the console and Workbench behind one HTTPS port with [Serve the container on one HTTPS port](/guides/container-https).

Each person signs in with their own account and gets private chat history, private document collections, and private memory — with no per-seat fees.

<details>
<summary>Good to know</summary>

- **Personal memory stays private on failover:** By default, Workbench holds a person's saved memory notes back from cloud models unless they explicitly choose **Send for this chat**.
- **Idle unload & wake on demand:** Leave models configured to unload when idle and wake automatically on the next prompt so your GPU stays cool and quiet when nobody is chatting.
- **Container restarts:** Because a container has no OS keyring, sign in to the NAS console after a server reboot to unlock the control root — or mount a passphrase file for unattended unlock as described in [Install with Docker / NAS](/install#docker).
- **Shared model folders:** If you store GGUF files on a NAS share, map `/models` on your gaming PC under **Settings → Model storage** so both machines see the same files without duplicating multi-gigabyte weights.

</details>
