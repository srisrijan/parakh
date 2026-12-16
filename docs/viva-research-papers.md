# Parakh: research papers for the viva

Each paper below is tied to one design decision in Parakh, so you can say **"we did X because of paper Y."**
★ marks the papers to actually read (or at least read the abstract and conclusion) before the viva.

---

## A. Technical: RAG and grounded question generation (Pillar 1)

| # | Paper | What it says | Where it shows up in Parakh |
|---|---|---|---|
| A1 ★ | Lewis et al., "Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks," *NeurIPS* 2020. arXiv:2005.11401 | The paper that introduced RAG: fetch relevant passages, then generate from them. Gives more factual, more checkable output than the model's memory alone. | The whole Phase 3 pipeline: extract → chunk → embed → retrieve → generate. |
| A2 | Gao et al., "Retrieval-Augmented Generation for Large Language Models: A Survey," arXiv:2312.10997, 2023 | Sorts RAG into Naive, Advanced and Modular. Covers chunking, hybrid retrieval and evaluation. | Parakh counts as **Advanced RAG**: structure-aware chunking, hybrid retrieval, fusion, and a check after generation. |
| A3 ★ | Ji et al., "Survey of Hallucination in Natural Language Generation," *ACM Computing Surveys* 55(12), 2023 | LLMs produce fluent but unsupported text. Grounding and verification reduce this. | Why each question must carry a verbatim `source_quote`, and why we run the trigram ≥ 0.80 and cosine ≥ 0.65 grounding check. |
| A4 ★ | Cormack, Clarke & Büttcher, "Reciprocal Rank Fusion outperforms Condorcet and individual rank learning methods," *SIGIR* 2009, pp. 758–759 | Score = Σ 1/(k + rank). This simple method beats each individual ranker. k = 60 worked best. | `match_chunks_hybrid()` fuses dense and full-text results with RRF, **k = 60**. |
| A5 | Robertson & Zaragoza, "The Probabilistic Relevance Framework: BM25 and Beyond," *Foundations and Trends in IR* 3(4), 2009 | The theory behind keyword (lexical) ranking. | The keyword half of hybrid search (Postgres full-text). It catches exact terms such as "Section 4.2", algorithm names and formula names. |
| A6 | Karpukhin et al., "Dense Passage Retrieval for Open-Domain QA," *EMNLP* 2020 | Dense vector retrieval beats BM25 on meaning-based matches. | The dense (pgvector cosine) half of hybrid search. |
| A7 ★ | Thakur et al., "BEIR: A Heterogeneous Benchmark for Zero-shot Evaluation of IR Models," *NeurIPS Datasets & Benchmarks* 2021 | Dense retrievers often fall *below* BM25 on new domains. Combining both is the robust choice. | **The best evidence for hybrid search.** A teacher's course notes are out-of-domain for any embedding model. |
| A8 | Nussbaum, Morris, Duderstadt & Mulyar, "Nomic Embed: Training a Reproducible Long Context Text Embedder," arXiv:2402.01613 (TMLR 2025) | A 137M-parameter open embedding model with 8192-token context that beats OpenAI ada-002 and text-embedding-3-small on MTEB and LoCo. | Decision D-10: `nomic-embed-text-v1.5` (768-d), run locally on CPU. It's free and private, so course material never leaves the machine. |
| A9 | Malkov & Yashunin, "Efficient and robust approximate nearest neighbor search using HNSW graphs," *IEEE TPAMI* 42(4), 2020 | The graph index behind fast vector search. | pgvector's HNSW index on chunk embeddings. |
| A10 | Liu et al., "Lost in the Middle: How Language Models Use Long Contexts," *TACL* 2024 | LLMs ignore information buried in the middle of long prompts. | Why we retrieve a *small* set of top-ranked chunks instead of stuffing in the whole PDF. |
| A11 ★ | Kurdi, Leo, Parsia, Sattler & Al-Emari, "A Systematic Review of Automatic Question Generation for Educational Purposes," *IJAIED* 30, 121–204, 2020 | Reviews 93 AQG papers. A recurring weakness is that generated questions are hard to evaluate and need a human check. | Our **teacher review queue**: nothing enters the bank until a teacher accepts it, and each question is shown next to its source page. |
| A12 | Haladyna, Downing & Rodriguez, "A Review of Multiple-Choice Item-Writing Guidelines," *Applied Measurement in Education* 15(3), 2002 | 31 evidence-based rules for writing good MCQs (plausible distractors, no "all of the above", and so on). | Can go into the generation prompt and into review criteria. |
| A13 | Es et al., "RAGAS: Automated Evaluation of Retrieval Augmented Generation," *EACL* 2024 (demo) | Metrics for faithfulness, answer relevance and context relevance. | Future work: score generation quality automatically. Pair it with `generation_runs` logging. |

## B. Technical: offline BLE mesh and sync (Pillar 3)

| # | Paper | What it says | Where it shows up in Parakh |
|---|---|---|---|
| B1 ★ | Darroudi & Gomez, "Bluetooth Low Energy Mesh Networks: A Survey," *Sensors* 17(7):1467, 2017 | Compares standard, academic and proprietary BLE mesh designs, **flooding versus routing**. | Why we chose a routing-based design over the flooding used by standard Bluetooth Mesh. |
| B2 ★ | Baert, Rossey, Shahid & Hoebeke, "The Bluetooth Mesh Standard: An Overview and Experimental Evaluation," *Sensors* 18(8):2409, 2018 | Measures round-trip time and scalability of Bluetooth SIG Mesh. Flooding congests as node count grows. | A hall of 60 phones counts as a dense network, where managed-flooding congestion is a real risk. |
| B3 | Bluetooth SIG, *Mesh Profile Specification* v1.0, 2017 | The official standard (managed flooding, relays, TTL). | The baseline to compare against. |
| B4 | Perkins & Bhagwat, "Highly Dynamic Destination-Sequenced Distance-Vector Routing (DSDV)," *ACM SIGCOMM* 1994 | Distance-vector routing for ad-hoc networks, with sequence numbers to prevent loops. | Parakh's mesh routing is a **distance-vector** protocol. |
| B5 ★ | De Couto, Aguayo, Bicket & Morris, "A High-Throughput Path Metric for Multi-Hop Wireless Routing (ETX)," *ACM MobiCom* 2003 | Hop count is a bad metric. Cost links by expected transmissions (loss in both directions). Up to 2× throughput. | **Exactly our claim:** "the shortest path through a weak link is worse than a longer path through strong ones." We cost links by RSSI, loss, latency and ACK rate. |
| B6 | Vahdat & Becker, "Epidemic Routing for Partially-Connected Ad Hoc Networks," Duke Tech Report CS-2000-06, 2000 | Store-and-forward: nodes carry messages until a path appears. | Every phone acts as a temporary **packet store** as well as a relay. |
| B7 | Fall, "A Delay-Tolerant Network Architecture for Challenged Internets," *ACM SIGCOMM* 2003 | Architecture for networks with no continuous end-to-end path. | The hall mesh is a delay-tolerant network: the answers only need to reach the server *eventually*. |
| B8 ★ | Kleppmann, Wiggins, van Hardenberg & McGranaghan, "Local-first software: You own your data, in spite of the cloud," *Onward!* 2019 | Apps should keep working on local data and sync later. | "**The mesh only carries results; the exam runs locally regardless.**" The same idea drives the IndexedDB offline queue in the web runner. |
| B9 | Helland, "Idempotence Is Not a Medical Condition," *ACM Queue* 10(4), 2012 | In distributed systems, messages get retried, so every operation must be safe to repeat. | Answer writes keyed by `packet_id` + `client_seq`, so replaying a batch twice is a no-op. |
| B10 | Shapiro, Preguiça, Baquero & Zawirski, "Conflict-free Replicated Data Types," *SSS* 2011 | Ways to merge concurrent updates that always converge. | The theory behind "the newest `client_seq` wins" reconciliation. |
| B11 | Lamport, "Time, Clocks, and the Ordering of Events in a Distributed System," *CACM* 21(7), 1978 | You can't trust physical clocks across machines. Use logical ordering. | **Server-authoritative timer** (we don't trust the student's clock) and sequence numbers instead of timestamps. |

## C. Proctoring and integrity

| # | Paper | What it says | Where it shows up in Parakh |
|---|---|---|---|
| C1 ★ | Coghlan, Miller & Paterson, "Good Proctor or 'Big Brother'? Ethics of Online Exam Supervision Technologies," *Philosophy & Technology* 34, 2021 | AI proctoring raises fairness, privacy and false-positive concerns. Atypical eye or head movement gets flagged. | Why Parakh proctoring is "**honest scope**": it records presence and focus signals only, and decision D-09 says **never auto-submit** on a fullscreen exit. |
| C2 | Nigam, Pasricha, Singh & Churi, "A systematic review on AI-based proctoring systems," *Education and Information Technologies* 26, 2021 | Reviews techniques and their limits. | Supports our choice of lightweight browser signals over webcam AI. |

## D. Psychology: how testing improves learning

| # | Paper | Key finding | Link to Parakh |
|---|---|---|---|
| D1 ★ | Roediger & Karpicke, "Test-Enhanced Learning," *Psychological Science* 17(3), 249–255, 2006 | Students who took a test remembered **more after one week** than students who re-read, even though re-reading *felt* better. This is the **testing effect**. | Frequent low-stakes tests are themselves a learning tool, not just measurement. |
| D2 ★ | Karpicke & Roediger, "The Critical Importance of Retrieval for Learning," *Science* 319, 966–968, 2008 | Repeated *retrieval*, not repeated study, drives long-term retention. | Supports making question generation cheap, so teachers can test more often. |
| D3 ★ | Dunlosky et al., "Improving Students' Learning With Effective Learning Techniques," *Psychological Science in the Public Interest* 14(1), 4–58, 2013 | Of 10 study techniques, only **practice testing** and **distributed practice** rated "high utility". Highlighting and re-reading rated low. | The strongest one-line citation for why an assessment platform helps learning. |
| D4 | Rowland, "The effect of testing versus restudy on retention: a meta-analytic review," *Psychological Bulletin* 140(6), 2014 | Meta-analysis confirming the testing effect, stronger when feedback is given. | Results screen with correct answers. |
| D5 ★ | Adesope, Trevisan & Sundararajan, "Rethinking the Use of Tests: A Meta-Analysis of Practice Testing," *Review of Educational Research* 87(3), 659–701, 2017 | 118 studies: practice tests beat restudy and all other conditions. **MCQ practice tests were especially effective.** | Supports our MCQ-heavy generated tests. |
| D6 | Butler & Roediger, "Feedback enhances the positive effects and reduces the negative effects of multiple-choice testing," *Memory & Cognition* 36(3), 2008 | MCQs can make students "learn" wrong distractors. Feedback removes this. | Why results should show the correct answer and explanation. |
| D7 | Marsh, Roediger, Bjork & Bjork, "The memorial consequences of multiple-choice testing," *Psychonomic Bulletin & Review* 14(2), 2007 | Same risk: plausible lures can be remembered as true. | Another reason teachers review AI-made distractors. |
| D8 | Cepeda et al., "Distributed practice in verbal recall tasks," *Psychological Bulletin* 132(3), 2006 | Spacing practice over time beats cramming (the **spacing effect**). | Scheduled tests across a semester. Future work: spaced re-testing of weak topics. |
| D9 ★ | Black & Wiliam, "Assessment and Classroom Learning," *Assessment in Education* 5(1), 7–74, 1998 | **Formative assessment** (used to adjust teaching) produces large learning gains. | Per-question analytics and topic scores let teachers see what the class didn't understand. |
| D10 | Hattie & Timperley, "The Power of Feedback," *Review of Educational Research* 77(1), 81–112, 2007 | Good feedback answers three questions: Where am I going? How am I going? Where to next? | Design guide for the results page. |
| D11 | Bjork, "Memory and metamemory considerations in the training of human beings," in *Metacognition*, MIT Press, 1994 | **Desirable difficulties**: effortful retrieval feels harder but sticks better. | Why tests should be challenging, not trivial. |

## E. Psychology: anxiety, motivation, live quizzes

| # | Paper | Key finding | Link to Parakh |
|---|---|---|---|
| E1 ★ | Agarwal, D'Antonio, Roediger, McDermott & McDaniel, "Classroom-based programs of retrieval practice reduce middle school and high school students' test anxiety," *J. Applied Research in Memory and Cognition* 3(3), 131–139, 2014 | Survey of 1,408 students: **72% said frequent low-stakes quizzing made them less nervous** about exams, and 92% said it helped them learn. (Self-report, so not causal.) | **Psychological argument:** frequent practice tests make students more familiar with the format, which lowers anxiety. |
| E2 | Cassady & Johnson, "Cognitive Test Anxiety and Academic Performance," *Contemporary Educational Psychology* 27(2), 2002 | Higher cognitive test anxiety goes with lower exam scores. | Why a calm UI matters: clear "Saved 3s ago", "Offline, your answers are on this device" messages, and no surprise auto-submit. |
| E3 | Sweller, "Cognitive Load During Problem Solving," *Cognitive Science* 12(2), 1988 | Working memory is limited. Extra load from the interface hurts performance. | The design rules for the exam surface: minimal UI and a clear question palette. |
| E4 ★ | Wang & Tahir, "The effect of using Kahoot! for learning – A literature review," *Computers & Education* 149, 103818, 2020 | 93 studies: game-based live quizzes improve learning performance, engagement and classroom dynamics, and can lower anxiety. | Phase 4 **live quiz with room codes and leaderboard**. |
| E5 | Wilson, Shenhav, Straccia & Cohen, "The Eighty Five Percent Rule for optimal learning," *Nature Communications* 10, 4646, 2019 | Learning is fastest at about 85% accuracy (an error rate of about 15%). | Supports **adaptive difficulty** (step difficulty up or down based on rolling accuracy). |

---

## Likely viva questions and short answers

1. **Why RAG instead of just asking ChatGPT for questions?** Generic LLMs write about the *topic*, not the *material taught*, and they hallucinate (A3). RAG grounds each question in the teacher's own PDF, with a page number for checking (A1, A11).
2. **Why hybrid search?** Dense search misses exact terms like "Section 4.2" or "Dijkstra", and fails out-of-domain (A7). BM25 catches those terms (A5). RRF merges both without tuning weights (A4).
3. **How do you stop hallucinated questions?** A verbatim source quote must be found in the chunk (trigram ≥ 0.80), and question + answer must be semantically close to it (cosine ≥ 0.65, calibrated). Failures are flagged, never hidden, and a teacher approves every question.
4. **Why not use standard Bluetooth Mesh?** It uses managed flooding, which congests in dense rooms (B2). We use distance-vector routing with an ETX-style link cost (B4, B5).
5. **What if the mesh fails completely?** The exam runs locally and answers stay on every device (local-first, B8). Sync is idempotent, so replays are harmless (B9).
6. **Why not trust the device clock?** Clocks drift and can be changed on purpose (B11). The deadline is stamped on the server.
7. **Isn't proctoring invasive?** We only record focus and presence signals and say what a browser *cannot* see. We never auto-submit on a false positive (C1).
8. **How does this help students psychologically?** The testing effect (D1–D5): retrieval beats re-reading. Frequent low-stakes tests lower anxiety (E1). Feedback corrects MCQ misconceptions (D6). Analytics enable formative teaching (D9).
9. **Limitations to admit honestly:** the BLE mesh is still a research track (Phase 6). The LLM provider is not finalised. The grounding thresholds were calibrated on a small sample. The anxiety evidence (E1) is self-reported.
