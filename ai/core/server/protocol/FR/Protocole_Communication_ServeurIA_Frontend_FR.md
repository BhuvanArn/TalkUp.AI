# 🧠 Protocole de Communication WebSocket — Serveur IA ↔ Frontend
**Version 1.0 — Octobre 2025**

## 1. Introduction
Ce document définit le protocole de communication entre le **Serveur IA** (implémenté en C++ avec Crow)
et le **Frontend** de l'application: Talkup.AI. Il vise à assurer une communication fiable et extensible
entre le client et le serveur, notamment pour la transmission en temps réel de données audio/vidéo
et la délégation de traitements à des microservices Python (ex: Speech-to-Text, Vision, etc.).

---

## 2. Structure générale des messages
Les communications entre le Frontend et le Serveur IA se font via **WebSocket**.
Tous les messages sont au format **JSON** et doivent contenir les champs suivants :

| Champ | Type | Description |
|-------|------|-------------|
| `type` | string | Type du message (ex: `ping`, `stream_chunk`, `error`) |
| `timestamp` | uint_64 | Horodatage UNIX du message |
| `data` | object | Contenu spécifique au message |

---

## 3. Niveau basique — Tests et connexion
Le serveur doit gérer des commandes simples pour tester la disponibilité et l’état de la connexion.

**Messages pris en charge :**
- `ping` → utilisé par le client pour tester la connexion.
- `status` → permet d’obtenir des informations sur l’état du serveur IA.
- `error` → message retourné en cas d’erreur de protocole.

---

## 4. Niveau applicatif — Transmission audio/vidéo
Le Frontend peut envoyer des flux audio et vidéo pour traitement. **Important :** le Serveur IA **ne se contente pas** d’envoyer uniquement une transcription textuelle. Selon le traitement demandé, il peut renvoyer :
- un flux média (audio ou vidéo) traité/annoté (`stream_output`), et/ou
- une référence/id de texte (nom de fichier ou identifiant de transcription) (`transcript_name` ou `text_id`), plutôt que le texte brut lui‑même.

**Types de messages :**
- `stream_start` : début de flux (type : `audio`, `video`, etc.)
- `stream_chunk` : envoi d’un fragment (binaire encodé en Base64 ou frame WebSocket binaire)
- `stream_end` : fin du flux.

**Réponses possibles du Serveur IA :**
- `stream_output` : renvoie un flux média traité (champ `data` contenant le binaire encodé en Base64 ou un identifiant de ressource)
- `transcript_name` / `text_id` : nom ou identifiant de la transcription produite (ex: `"transcript_20251015_001.txt"`)
- `analysis_result` : résultats analytiques (métadonnées, labels, timecodes, etc.)

### Exemple : Frontend → Serveur IA
```json
{
  "key": "exemple_key",
  "type": "stream_chunk",
  "stream_id": "abc123",
  "format": "audio",
  "timestamp": 1739592334,
  "data": "<base64 encoded chunk>"
}
```

### Exemple : Serveur IA → Frontend (flux média traité)
```json
{
  "key": "exemple_key",
  "type": "stream_output",
  "stream_id": "abc123",
  "format": "audio",
  "timestamp": 1739592350,
  "data": "<base64 encoded processed chunk or resource id>"
}
```

Le format de type peut être `audio`, `video`, `image` ou `text` selon le contenu du flux.

### Exemple : Serveur IA → Frontend (nom du texte / identifiant)
```json
{
  "key": "exemple_key",
  "type": "transcript_name",
  "stream_id": "abc123",
  "text_id": "transcript_20251015_001.txt",
  "timestamp": 1739592360
}
```

---

## 4.5 Contexte de simulation — entreprise et offre d'emploi

Avant d'envoyer des `stream_chunk` audio, le Frontend **doit** enregistrer le contexte métier via `simulation_context`. Ce contexte alimente le prompt système du LLM (STS).

**Ordre recommandé :** connexion WS → `simulation_context` → `simulation_context_ack` → `stream_chunk`.

### Exemple : Frontend → Serveur IA

```json
{
  "key": "exemple_key",
  "type": "simulation_context",
  "stream_id": "019bf2a0-....",
  "format": "json",
  "timestamp": 1739592334,
  "data": {
    "language": "French",
    "interviewType": "technical",
    "company": {
      "name": "Acme Digital",
      "description": "ESN specialisee en transformation digitale."
    },
    "jobOffer": {
      "title": "Developpeur Backend Java",
      "description": "Mission SI bancaire microservices.",
      "requirements": "Java 17, Spring Boot, Kafka."
    },
    "additionalInfo": "Notes complementaires (CV resume, objectifs)."
  }
}
```

### Exemple : Serveur IA → Frontend

```json
{
  "key": "exemple_key",
  "type": "simulation_context_ack",
  "stream_id": "019bf2a0-....",
  "format": "text",
  "timestamp": 1739592335,
  "data": "simulation context registered"
}
```

---

## 4.6 Transcription du candidat avant la réponse — `transcription`

Pendant une simulation, un `stream_chunk` audio reçoit ces messages, toujours dans cet ordre :

1. `transcription` : le texte du candidat, dès que Whisper l'a reconnu comme de la parole. Le recruteur prépare encore sa réponse : le Frontend affiche le texte et peut signaler que le recruteur réfléchit.
2. `sts_chunk`, une fois par phrase de la réponse (voir 4.7).
3. `sts_result` (ou `error`) : la fin de la réponse du recruteur. Son champ `transcription` répète le même texte : le Frontend ne l'ajoute pas une deuxième fois.

`transcription` n'est **pas** envoyé quand Whisper n'a entendu que du bruit (la réponse est alors « pouvez-vous répéter ? ») ni quand l'entretien est terminé. Un `sts_result` vide peut suivre une `transcription` si l'entretien se termine pendant la réponse. Le microservice STS enregistre le tour côté backend à la fin de la réponse ; le Serveur IA n'enregistre rien.

Le microservice STS envoie au Serveur IA `{"type": "transcription", "request_id": 7, "text": "..."}` ; le Serveur IA le relaie ainsi, `data` contenant ce JSON sérialisé (comme pour `sts_result`) :

```json
{
  "key": "exemple_key",
  "type": "transcription",
  "stream_id": "019bf2a0-....",
  "format": "text",
  "timestamp": 1739592340,
  "data": "{\"type\":\"transcription\",\"request_id\":7,\"text\":\"Je travaille comme développeur depuis trois ans.\"}"
}
```

---

## 4.7 La réponse du recruteur phrase par phrase — `sts_chunk`

Le recruteur parle dès sa première phrase : le microservice STS reçoit le texte du LLM en flux, le découpe en phrases et les synthétise une à une pendant que la suivante s'écrit. Chaque phrase part en `sts_chunk` dès que son audio est prêt :

```json
{"type": "sts_chunk", "request_id": 7, "index": 0, "text": "Merci pour cette présentation.", "audio_chunks": ["<WAV en base64>", "..."]}
```

- `index` numérote les phrases de la réponse à partir de 0. Les `sts_chunk` d'un tour arrivent dans l'ordre, avant son `sts_result`.
- `audio_chunks` sont des WAV autonomes, comme ceux de `sts_result`. Le Frontend joue les phrases à la suite et affiche `text` au fil de la voix.
- Le `sts_result` qui suit clôt le tour. Son `response` est la réponse entière (les phrases jointes par une espace) et son `audio_chunks` est vide quand la réponse est venue en `sts_chunk`. Il garde `phase` et `simulation_complete` : le Frontend termine l'appel une fois la dernière phrase entendue.
- L'accueil (`session_start`) est envoyé de la même façon, sans `transcription`.
- Quand le LLM échoue, ou que le contrôle du rôle de recruteur arrête la réponse, entre deux phrases, le tour se clôt par un `sts_result` normal dont le `response` est ce qui a été dit. Quand la synthèse vocale échoue, il se clôt par une `error` après les `sts_chunk` déjà envoyés : ce qui a été dit reste dit, mais le backend ne l'enregistre pas. Un entretien terminé pendant la réponse reçoit un `sts_result` vide.

Le Serveur IA relaie un `sts_chunk` comme une `transcription`, avec `format: "audio"`. Le microservice STS enregistre le tour côté backend à la fin de la réponse ; le Serveur IA n'enregistre rien.

## 4.8 Le candidat qui reprend après une pause — `turn_id` et `turn_cancel`

Le tour du candidat se termine après un silence (1,1 s). Une pause plus longue, pour respirer ou réfléchir, envoie seul le début de la réponse. Si le candidat reparle avant que la réponse soit entendue, le Frontend reprend ce tour et le STS répond aux deux parties comme à un seul tour.

- Chaque `stream_chunk` audio porte un `turn_id` (un identifiant aléatoire que le Frontend donne à chaque réponse). Le Serveur IA le transmet au STS, qui le répète dans chaque message de ce tour : `transcription`, `sts_chunk`, `sts_result`, et l'`error` qui le termine.
- Tant qu'aucun `sts_chunk` du tour n'est arrivé, le candidat qui reparle (200 ms de voix) fait envoyer au Frontend :

```json
{
  "key": "exemple_key",
  "type": "turn_cancel",
  "stream_id": "abc123",
  "interview_id": "abc123",
  "turn_id": "6f1c…",
  "format": "text",
  "timestamp": 1739592334,
  "data": "{}"
}
```

- `turn_cancel` ne reçoit pas de réponse. Le Serveur IA l'envoie au STS en 250 ms environ, même pendant la réponse en cours. Un identifiant de plus de 128 caractères est ignoré. Le STS ne l'accepte que tant qu'aucune phrase de cette réponse n'est partie : une réponse est entendue en entier ou pas du tout.
- Un tour annulé se clôt par un `sts_result` vide qui porte `"cancelled": true` et son `turn_id`. Sa `transcription` a pu être envoyée avant ; rien n'est enregistré côté backend et le tour n'est pas analysé.
- Le tour suivant commence par le texte annulé : sa `transcription` porte la réponse entière et `"merged": true`, et le Frontend remplace par elle le dernier texte du candidat. Quand ce tour suivant n'est que du bruit ou trop court pour être entendu, le STS répond au texte gardé seul.
- Quand une réponse part malgré tout (l'annulation est arrivée trop tard) alors qu'une réponse suivante est déjà envoyée, le Frontend annule aussi celle-ci : le recruteur ne répond jamais deux fois, et son texte ouvre la réponse suivante du candidat.

---

## 5. Niveau avancé — Serveur IA ↔ Microservices
Le protocole est conçu pour évoluer vers une architecture modulaire où le Serveur IA délègue certaines tâches à des microservices Python.

**Messages internes :**
- `task_request` : envoi d’une tâche à un microservice
- `task_result` : retour du résultat au Serveur IA

Chaque message est lié à un `session_id` et un `service_type`.

---

## 6. Sécurité et versioning
- Utiliser **WSS (WebSocket sécurisé)**
- Authentification via **token** ou **clé API**
- Un champ `protocol_version` permet de gérer la compatibilité entre versions

---

## 7. Conclusion
Ce protocole fournit une base solide pour la communication en temps réel entre un Frontend et un Serveur IA,
tout en restant extensible vers une architecture microservices. Il est conçu pour être **simple**, **robuste** et **évolutif**.
