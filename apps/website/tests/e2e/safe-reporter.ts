import type {
  Reporter,
  TestCase,
  TestError,
  TestResult,
} from "@playwright/test/reporter";

function redact(value: string) {
  return value
    .replace(
      /([?&](?:token_hash|token|code|access_token|refresh_token|email|password)=)[^&\s"'<>]+/gi,
      "$1[redacted]",
    )
    .replace(
      /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g,
      "[redacted token]",
    )
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[redacted email]")
    .replace(
      /((?:service[_ -]?role|anon|jwt|api)[_ -]?(?:key|secret)?\s*[=:]\s*)\S+/gi,
      "$1[redacted]",
    );
}

export default class SafeReporter implements Reporter {
  private passed = 0;
  private failed: Array<{ title: string; messages: string[] }> = [];

  onBegin() {}

  onError(error: TestError) {
    this.failed.push({
      title: "Test runner",
      messages: [
        redact(error.message ?? "Test runner failed without an error message."),
      ],
    });
  }

  onTestEnd(test: TestCase, result: TestResult) {
    if (result.status === "passed") {
      this.passed += 1;
      return;
    }

    this.failed.push({
      title: test.title,
      messages: result.errors.map((error) =>
        redact(
          [error.message, error.stack].filter(Boolean).join("\n") ||
            "Test failed without an error message.",
        ),
      ),
    });
  }

  onEnd() {
    console.log(
      `Browser E2E: ${this.passed} passed, ${this.failed.length} failed.`,
    );
    for (const failure of this.failed) {
      console.error(`FAILED: ${failure.title}`);
      for (const message of failure.messages) {
        console.error(redact(message));
      }
    }
  }
}
