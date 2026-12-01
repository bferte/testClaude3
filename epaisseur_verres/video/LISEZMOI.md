# Vidéo de présentation

- `presentation.mp4` : tour de l'outil V2 (2 min 31, 1600 × 900, sans son, sous-titrée).
- `index.html` : page de lecture avec chapitres cliquables (`affiche.jpg` en affiche).
- `tourner.js` : tournage automatique (Playwright) ; le passage en rendu réaliste est accéléré ×4 au montage.

Refaire la vidéo :

```bash
node epaisseur_verres/video/tourner.js sortie_video
ffmpeg -i sortie_video/brut.webm -filter_complex "[0:v]trim=0:62,setpts=PTS-STARTPTS[a];[0:v]trim=62:96,setpts=(PTS-STARTPTS)/4[b];[0:v]trim=96,setpts=PTS-STARTPTS[c];[a][b][c]concat=n=3:v=1:a=0,fps=30,format=yuv420p[v]" -map "[v]" -c:v libx264 -preset slow -crf 26 -movflags +faststart epaisseur_verres/video/presentation.mp4
```

Les instants de coupe (62 s et 96 s) et les chapitres de `index.html` sont à reprendre si le scénario change
(`sortie_video/chapitres.json` donne les temps bruts).
