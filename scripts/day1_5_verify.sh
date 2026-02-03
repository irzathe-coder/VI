#!/bin/bash
# VI Backend - Day-1.5 Verification Script
# Run all verification tests for backend hardening

set -e

echo "============================================"
echo "VI Backend Day-1.5 Verification Tests"
echo "============================================"
echo ""

BASE_URL="http://127.0.0.1:3001/api/v1"

# Colors
GREEN='\033[0;32m'
RED='\033[0;31m'
NC='\033[0m' # No Color

pass() { echo -e "${GREEN}✓ PASS${NC}: $1"; }
fail() { echo -e "${RED}✗ FAIL${NC}: $1"; exit 1; }

echo "1. Health Check"
echo "---------------"
HEALTH=$(curl -s "$BASE_URL/health")
echo "$HEALTH" | jq .
if echo "$HEALTH" | jq -e '.status == "healthy"' > /dev/null; then
  pass "Health endpoint returns healthy status"
else
  fail "Health check failed"
fi
echo ""

echo "2. Models Endpoint"
echo "------------------"
MODELS=$(curl -s "$BASE_URL/models")
echo "$MODELS" | jq '.models[] | {id, contextSize, supportsThinking}'
if echo "$MODELS" | jq -e '.models[0].contextSize' > /dev/null; then
  pass "Models have contextSize enrichment"
else
  fail "Models missing contextSize"
fi
echo ""

echo "3. Thread CRUD"
echo "--------------"
THREAD=$(curl -s -X POST "$BASE_URL/threads" \
  -H "Content-Type: application/json" \
  -d '{"title":"Verification Test"}')
THREAD_ID=$(echo "$THREAD" | jq -r '.id')
echo "Created thread: $THREAD_ID"
if [ "$THREAD_ID" != "null" ]; then
  pass "Thread creation works"
else
  fail "Thread creation failed"
fi
echo ""

echo "4. Chat Generation"
echo "------------------"
# Use first available model
MODEL=$(echo "$MODELS" | jq -r '.models[0].name')
echo "Using model: $MODEL"
CHAT=$(curl -s -X POST "$BASE_URL/chat/generate" \
  -H "Content-Type: application/json" \
  -d "{\"message\":\"Say hi in 3 words\",\"model\":\"$MODEL\",\"threadId\":\"$THREAD_ID\"}")
echo "$CHAT" | jq '{threadId, model, packetId}'
if echo "$CHAT" | jq -e '.message.content' > /dev/null; then
  pass "Chat generation works"
else
  fail "Chat generation failed"
fi
echo ""

echo "5. Error Handling - Invalid Model"
echo "----------------------------------"
ERR_MODEL=$(curl -s -X POST "$BASE_URL/chat/generate" \
  -H "Content-Type: application/json" \
  -d '{"message":"test","model":"nonexistent","createThread":true}')
echo "$ERR_MODEL" | jq .
if echo "$ERR_MODEL" | jq -e '.error.code == "MODEL_NOT_FOUND"' > /dev/null; then
  pass "MODEL_NOT_FOUND error code returned"
else
  fail "Wrong error code for invalid model"
fi
echo ""

echo "6. Error Handling - Malformed JSON"
echo "-----------------------------------"
ERR_JSON=$(curl -s -X POST "$BASE_URL/chat/generate" \
  -H "Content-Type: application/json" \
  -d '{"bad": json')
echo "$ERR_JSON" | jq .
if echo "$ERR_JSON" | jq -e '.error.code == "PARSE_ERROR"' > /dev/null; then
  pass "PARSE_ERROR for malformed JSON"
else
  fail "Wrong error code for malformed JSON"
fi
echo ""

echo "7. Error Handling - Empty Prompt"
echo "---------------------------------"
ERR_EMPTY=$(curl -s -X POST "$BASE_URL/chat/generate" \
  -H "Content-Type: application/json" \
  -d '{"message":"","createThread":true}')
echo "$ERR_EMPTY" | jq .
if echo "$ERR_EMPTY" | jq -e '.error.code == "VALIDATION_ERROR"' > /dev/null; then
  pass "VALIDATION_ERROR for empty prompt"
else
  fail "Wrong error code for empty prompt"
fi
echo ""

echo "8. Security - Localhost Check"
echo "------------------------------"
ERR_SPOOF=$(curl -s -X POST "$BASE_URL/chat/generate" \
  -H "Content-Type: application/json" \
  -H "X-Forwarded-For: 8.8.8.8" \
  -d '{"message":"test"}')
echo "$ERR_SPOOF" | jq .
if echo "$ERR_SPOOF" | jq -e '.error.code == "SECURITY_ERROR"' > /dev/null; then
  pass "Localhost restriction enforced"
else
  fail "Localhost restriction not working"
fi
echo ""

echo "9. Security - Payload Limit"
echo "----------------------------"
# Generate 1.1MB payload
python3 -c "import json; print(json.dumps({'message': 'A'*1100000}))" > /tmp/bigpayload.json
ERR_SIZE=$(curl -s -X POST "$BASE_URL/chat/generate" \
  -H "Content-Type: application/json" \
  -d @/tmp/bigpayload.json)
echo "$ERR_SIZE" | jq .
if echo "$ERR_SIZE" | jq -e '.error.message | contains("Payload too large")' > /dev/null; then
  pass "Payload size limit enforced"
else
  fail "Payload size limit not working"
fi
rm -f /tmp/bigpayload.json
echo ""

echo "============================================"
echo "All verification tests passed!"
echo "============================================"
