# Bulk data samples

Unlock **Admin → Bulk data → Import & Export**. Choose **Sample** for a template or **Download** for a backup. **Upload replaces the selected dataset across all years.** In shared mode this affects the team. Keep developer usage exports private.

Each version-1 sample is a JSON object with `type`, `version` and one array. The upload also accepts the array on its own.

| Sample | Upload row | Array | Fields |
| --- | --- | --- | --- |
| [Company holidays](company-holidays-sample.json) | Company Holidays | `holidays` | `date`, optional `name` |
| [Restricted pool](restricted-holidays-sample.json) | Restricted Holidays | `restrictedHolidays` | `date`, required `name` |
| [Developer usage](developer-usage-sample.json) | Developer Usage | `usage` | `employeeId`, `date`, optional `name`, `sprintName` and `quarterLabel`. Legacy rows without IDs retain their `devKey`. |

- Supply real `YYYY-MM-DD` dates. The app derives weekday and year from the date. It ignores supplied `day` and `year` values on import.
- Keep company and restricted dates separate. A weekend or company holiday cannot be selected as a restricted day on a sprint. Check usage against the declared pool before upload.
- Employee IDs match after removing punctuation and spaces and ignoring case. `PT-1042` and `pt1042` refer to one developer. Two different dates for the same developer and calendar year are rejected.
- Use **Evaluation Parameters → Import JSON** only for a full configuration export. Its `holidays` array holds date strings while the company holiday sample contains named rows.
