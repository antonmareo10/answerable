# Real worksheets used to test the parser

Eight printed worksheets from public sources, all public domain or openly licensed.
Each `.txt` file is the text layer of the original, taken without OCR, so the test measures the
parser and the cleanup step, not Tesseract. `expected.json` holds the hand-written labels.
Run `node tests/score-real.mjs` to score them (add `--detail --split dev` to list the misses).

How the text was taken: `pdftotext -layout` (Poppler) for PDFs, then line endings set to LF,
page breaks turned into new lines and stray backspace characters removed. The one HTML source was
turned into print-like text: block elements on their own lines, list markers written out,
alt-text lines dropped (a printout shows the picture, which OCR cannot read) and TeX fractions written as a/b.

`split` in `expected.json`: `dev` sheets were used while changing the parser. The two `holdout`
sheets were labelled before any change and their per-question results were not looked at while fixing.

| File | Source | Pages used | Licence |
|---|---|---|---|
| nws-atmosphere-quiz.txt | National Weather Service (NOAA), JetStream, "The Atmosphere - Review Questions". https://www.weather.gov/media/shv/education_resource_library/atmosphere/Atmosphere_Quiz.pdf | 1-2 (all) | Public domain, work of the U.S. federal government (17 U.S.C. 105) |
| census-normal-curve.txt | U.S. Census Bureau, Statistics in Schools, "Over the Hill: Aging on a Normal Curve", student version. https://www2.census.gov/programs-surveys/sis/resources/hm-2_student.pdf | 1-6 of 13 | Public domain, U.S. federal government work |
| census-place-of-my-state.txt | U.S. Census Bureau, Statistics in Schools, "The Place of My State", student version. https://www2.census.gov/programs-surveys/sis/resources/em-5_student.pdf | 1-3 (all) | Public domain, U.S. federal government work |
| sta-ks2-gps-2019.txt | Standards and Testing Agency, 2019 key stage 2 English grammar, punctuation and spelling, Paper 1: questions. https://dera.ioe.ac.uk/33460/1/STA198213e_2019_ks2_English_GPS_Paper1_questions.pdf | 4-9 of 32 (questions 1-12) | Crown copyright 2019, Open Government Licence v3.0. Contains material developed by the Standards and Testing Agency for 2019 national curriculum assessments and licensed under Open Government Licence v3.0 (https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/). The paper states it has no third-party content. |
| nara-written-document.txt | U.S. National Archives, "Written Document Analysis Worksheet". https://www.archives.gov/files/education/lessons/worksheets/written_document_analysis_worksheet_former.pdf | 1 (all) | Public domain, U.S. federal government work |
| nara-perspective.txt | U.S. National Archives, "Understanding Perspective in Primary Sources". https://www.archives.gov/files/education/lessons/document-analysis/english/understanding-perspective-in-primary-sources.pdf | 1 (all) | Public domain (stated on the sheet) |
| census-histograms.txt (holdout) | U.S. Census Bureau, Statistics in Schools, "Creating and Interpreting Histograms: Age Distribution of Householders in the United States", student version. https://www2.census.gov/programs-surveys/sis/resources/mm-7_student.pdf | 1-4 of 7 | Public domain, U.S. federal government work |
| im-g7-proportional-tables.txt (holdout) | IM 6-8 Math, Grade 7, Unit 2, Lesson 2 practice problems, "Introducing Proportional Relationships with Tables". https://im.kendallhunt.com/MS/students/2/2/2/practice.html | all | CC BY 4.0. Copyright 2017-2019 Open Up Resources, adaptations copyright 2019 Illustrative Mathematics (https://creativecommons.org/licenses/by/4.0/). Changed: converted from HTML to plain text as described above. |

Considered and not used: OpenStax end-of-chapter questions (the books are now CC BY-NC-SA and
OpenStax restricts use with AI tools), and a National Park Service Junior Ranger booklet (mostly
drawing and puzzle pages, not question-and-answer items).
